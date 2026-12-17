"""Prepare the two adult, sportswear-only Atlet models and their accessories.

Inputs are CC0 MakeHuman data, not the MakeHuman program. Use pack_textures.cjs
after this script. Paths, revisions and license notices are in docs/character.
"""
import argparse
import json
import struct
from functools import lru_cache
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from scipy import sparse
from scipy.spatial.transform import Rotation
from scipy.spatial import ConvexHull

DEST = Path(__file__).resolve().parents[2] / "assets/character"
HAIRS = {
    'crop': 'short03', 'wave': 'short01', 'bob': 'bob01', 'bun': 'ponytail01',
    'long': 'long01', 'curls': 'afro01', 'part': 'short02', 'pixie': 'bob02',
    'braid': 'braid01', 'buzz': 'short04'
}
EXTRAS = {'eye': 'eyes/high-poly', 'brow': 'eyebrows/eyebrow001', 'lash': 'eyelashes/eyelashes01',
          'runners':'clothes/shoes05',
          **{key: 'hair/' + name for key, name in HAIRS.items()}}


def obj(text, body=False):
    vs, uv, polys, uvs = [], [], [], []
    group = None
    for line in text.splitlines():
        p = line.split()
        if not p:
            continue
        if p[0] == 'v':
            vs.append(p[1:4])
        elif p[0] == 'vt':
            uv.append(p[1:3])
        elif p[0] == 'g':
            group = p[1]
        elif p[0] == 'f' and (not body or group == 'body'):
            ix = [item.split('/') for item in p[1:]]
            polygons = [ix] if body else [[ix[0], ix[j], ix[j + 1]] for j in range(1, len(ix) - 1)]
            for f in polygons:
                polys.append([int(item[0])-1 for item in f])
                uvs.append([int(item[1])-1 for item in f])
    return np.array(vs, float), np.array(uv, float), np.array(polys), np.array(uvs)


def smooth(t):
    x = np.clip(t, 0, 1)
    return x*x*(3-2*x)


def rot_to(a, b):
    a, b = a/np.linalg.norm(a), b/np.linalg.norm(b)
    axis = np.cross(a, b)
    return Rotation.from_rotvec(axis/np.linalg.norm(axis)*np.arccos(a @ b)).as_matrix()


def obj_attachment(pack, folder, world):
    name = folder.split('/')[-1]
    ref = f'{folder}/{name}'
    _, uv, polys, uvs = obj(pack.read(ref+'.obj').decode())
    data = pack.read(ref+'.mhclo').decode()
    assert 'CC0' in data
    scale = np.ones(3)
    coords = []
    reading = False
    for line in data.splitlines():
        p = line.split()
        if not p or p[0].startswith('#'):
            continue
        if p[0].endswith('_scale'):
            axis = 'xyz'.index(p[0][0])
            scale[axis] = abs(world[int(p[1]),axis]-world[int(p[2]),axis])/float(p[3])
        if reading:
            if not p[0].isdigit():
                if not coords:
                    continue
                break
            if len(p) == 1:
                coords.append(world[int(p[0])])
            else:
                coords.append(np.array(p[3:6],float) @ world[np.array(p[:3],int)] + scale*np.array(p[6:9],float))
        if p[0] == 'verts':
            reading = True
    assert len(coords) == polys.max()+1, (name,len(coords),polys.max())
    return np.array(coords),uv,polys,uvs


def subdivision(q):
    # Sparse Catmull-Clark stencil shared by positions, garment coordinates,
    # soft part weights, and every shape target.
    nv, nf = q.max()+1,len(q)
    edges = np.sort(np.stack((q, np.roll(q,-1,1)),axis=2).reshape(-1,2),1)
    e, indices = np.unique(edges,axis=0,return_inverse=True)
    index = indices.reshape(-1,4)
    ne = len(e)
    eye = sparse.eye(nv,format='csr')
    def connect(row, col, n, m):
        row,col = row.ravel(),col.ravel()
        return sparse.csr_matrix((np.ones(len(row)),(row,col)),(n,m))
    def avg(a):
        return sparse.diags(1/np.maximum(np.asarray(a.sum(1)).ravel(),1)) @ a
    fv = connect(np.repeat(np.arange(nf),4), q, nf, nv)
    ev = connect(np.repeat(np.arange(ne),2), e, ne, nv)
    ef = connect(index,np.repeat(np.arange(nf),4),ne,nf)
    mid = avg(ev)
    face = avg(fv)
    valence = np.asarray(fv.sum(0)).ravel()
    boundary = np.asarray(ef.sum(1)).ravel()==1
    edge = mid + sparse.diags(np.where(boundary,0,.5)) @ (avg(ef) @ face - mid)
    strength = np.where(valence<3,0,1/np.maximum(valence,1))
    vertex = eye + sparse.diags(strength) @ (avg(fv.T) @ face + 2 * avg(ev.T) @ mid - 3*eye)
    # Keep UV borders linear.
    if np.any(boundary):
        border = np.unique(e[boundary].ravel())
        vertex = vertex + sparse.diags(np.isin(np.arange(nv),border).astype(float)) @ (eye-vertex)
    faces = np.stack((q,nv+index,np.repeat(nv+ne+np.arange(nf),4).reshape(-1,4),nv+np.roll(index,1,1)),axis=2).reshape(-1,4)
    return sparse.vstack((vertex,edge,face),format='csr'),faces


def harmonic(q, v, weight, iterations):
    row = q.ravel()
    col = np.roll(q,1,axis=1).ravel()
    n = len(v)
    matrix = sparse.csr_matrix((np.ones(len(row)),(row,col)),(n,n))
    mean = sparse.diags(1/np.maximum(1,np.asarray(matrix.sum(1)).ravel())) @ matrix
    for _ in range(iterations):
        v = v + weight[:,None]*(mean @ v - v)
    return v


def quant(v, multiplier, dtype):
    lim = np.iinfo(dtype)
    return np.clip(np.round(v*multiplier),lim.min,lim.max).astype(dtype)


def write_bin(name, info, fields):
    fields = {k:np.ascontiguousarray(v) for k,v in fields.items()}
    desc = {k:[v.dtype.name,v.size] for k,v in fields.items()}
    header = json.dumps(dict(info=info,fields=desc),separators=(',',':')).encode()
    pad = lambda n: bytes(-n % 4)
    with (DEST / (name+'.bin')).open('wb') as out:
        out.write(struct.pack('<I',len(header)))
        out.write(header)
        out.write(pad(len(header)))
        for v in fields.values():
            out.write(v.tobytes())
            out.write(pad(v.nbytes))


def topology(uv, faces, uvs):
    ids, index = np.unique(np.stack((faces.ravel(),uvs.ravel()),axis=1),axis=0,return_inverse=True)
    if faces.shape[1]==4:
        index = index.reshape(-1,4)[:,[0,1,2,0,2,3]]
    assert max(index.max(),ids[:,0].max())<65536
    return dict(vertex=ids[:,0].astype('<u2'),uv=quant(uv[ids[:,1]],65535,'<u2'),tri=index.astype('<u2'))


class Base:
    def __init__(self, path):
        self.path = path
        self.v, self.uv,self.q,self.q_uv = obj((path/'3dobjs/base.obj').read_text(),True)
        self.n = self.q.max()+1
        self.bones = json.loads((path/'rigs/default.mhskel').read_text())
        self.weights = json.loads((path/'rigs/default_weights.mhw').read_text())['weights']
        self.sub,self.qsub = subdivision(self.q)
        self.arm = self.influence('upperarm','lowerarm','metacarpal','finger','wrist')
        self.fore = self.influence('lowerarm','metacarpal','finger','wrist')
        self.leg = self.influence('upperleg','lowerleg','foot','toe')
        self.foot = self.influence('foot','toe')

    @lru_cache(maxsize=48)
    def target(self,name):
        delta = np.zeros_like(self.v)
        p = self.path / ('targets/'+name+'.target')
        if not name.endswith('averagemuscle-averageweight'):
            raw = np.loadtxt(p)
            if raw.size:
                delta[raw[:,0].astype(int)] = raw[:,1:]
        return delta

    def influence(self,*names):
        total = np.zeros(len(self.v))
        for bone, w in self.weights.items():
            if bone.startswith(names):
                ix,weight = np.array(w).T
                total[ix.astype(int)] += weight
        return np.clip(total,0,1)

    def joint(self,v,name):
        joint = self.bones['bones'][name]['head']
        return v[self.bones['joints'][joint]].mean(0)

    def shape(self,sex,style):
        # Preserve the same adult head reference for the portrait fitting.
        # The low-muscle and soft targets use the opposite end of the source
        # muscle axis, not a rescaled athletic figure.
        muscle,weight,athletic,proportion = dict(
            regular=(.20,0,.08,.38), fit=(1,0,1,.38),
            thin=(-.72,-.83,0,0), slim=(-.25,-.68,0,.05),
            relaxed=(-.57,.14,0,0), broad=(-.20,.78,0,0),
            full=(-.64,1,0,0))[style]
        f = sex+'-young'
        v = self.v + self.target('macrodetails/caucasian-'+f)
        for mu,alpha in [('average',1-abs(muscle)),('max' if muscle>0 else 'min',abs(muscle))]:
            for wt,beta in [('average',1-abs(weight)),('max' if weight>0 else 'min',abs(weight))]:
                if alpha*beta == 0:
                    continue
                tag = f'{f}-{mu}muscle-{wt}weight'
                v += alpha*beta*(self.target('macrodetails/universal-'+tag) +
                                proportion*self.target('macrodetails/proportions/'+tag+'-idealproportions'))
        if style in ('relaxed','broad','full'):
            softness = {'relaxed':.43,'broad':.58,'full':.86}[style]
            v += softness*(self.target('stomach/stomach-tone-decr') +
                           .46*self.target('torso/torso-vshape-decr') +
                           .18*self.target('torso/torso-muscle-pectoral-decr'))
            for side in ('l','r'):
                for part,strength in [('upperarm',.28),('lowerarm',.14),('upperleg',.29),('lowerleg',.12)]:
                    v += softness*strength*self.target(f'armslegs/{side}-{part}-fat-incr')
        for side in ('l','r'):
            v += .92*self.target(f'armslegs/{side}-hand-fingers-distance-decr')
            v += .35*self.target(f'armslegs/{side}-hand-fingers-length-decr')
        if athletic:
            gain = athletic * (1 if sex=='male' else .50)
            v += gain * (.29*self.target('torso/torso-vshape-incr') +
                         .45*self.target('torso/torso-muscle-pectoral-incr') +
                         .22*self.target('torso/torso-muscle-dorsi-incr') +
                         .33*self.target('stomach/stomach-tone-incr'))
            for s in ('l','r'):
                for part, strength in [('upperarm',.53),('upperarm-shoulder',.79),('lowerarm',.34),
                                       ('upperleg',.50),('lowerleg',.32)]:
                    v += gain*strength*self.target(f'armslegs/{s}-{part}-muscle-incr')
        return v

    def relaxed_fingers(self, source):
        # A little more flexion towards the little finger. The three
        # phalanges rotate about their own joints in the hand's local frame.
        result = source.copy()
        for side,sign in [('L',1),('R',-1)]:
            axis = self.joint(source,'finger2-1.'+side)-self.joint(source,'finger5-1.'+side)
            axis /= np.linalg.norm(axis)
            for digit in range(2,6):
                linear = np.eye(3)
                translation = np.zeros(3)
                for segment,angle in enumerate([.08,.38,.20],start=1):
                    tag = f'finger{digit}-{segment}.{side}'
                    pivot = self.joint(source,tag)
                    rotation = Rotation.from_rotvec(-sign*angle*(.85+.09*(digit-2))*axis).as_matrix()
                    translation += linear @ (pivot - rotation @ pivot)
                    linear = linear @ rotation
                    weights = self.influence(tag)
                    active = weights>0
                    current = source[active]
                    result[active] += weights[active,None]*(current @ linear.T + translation - current)
        return result

    def pose(self, v):
        # A relaxed standing pose. Rotate the forearm about the elbow, not the origin.
        v = self.relaxed_fingers(v)
        out = v.copy()
        for side,sign in [('L',1),('R',-1)]:
            at = self.joint(v,'upperarm01.'+side)
            elbow = self.joint(v,'lowerarm01.'+side)
            wrist = self.joint(v,'wrist.'+side)
            shoulder = rot_to(elbow-at,np.array([.45*sign,-1,-.05]))
            direction = np.array([.51*sign,-1,.15])
            hand = rot_to(wrist-elbow,direction)
            # The thumb faces forward. Twist the forearm gradually while
            # preserving its axis, without opening both palms to the camera.
            extension = (v-elbow) @ (wrist-elbow) / np.dot(wrist-elbow,wrist-elbow)
            axis = direction/np.linalg.norm(direction)
            twist = Rotation.from_rotvec(-sign*.49*smooth((extension-.02)/.94)[:,None]*axis)
            fore = twist.apply((v-elbow) @ hand.T) + (elbow-at) @ shoulder.T + at
            upper = (v-at) @ shoulder.T + at
            mask = v[:,0]*sign>0
            out += mask[:,None]*(self.arm[:,None]*(upper-v) + self.fore[:,None]*(fore-upper))
            ankle = self.joint(v,'foot.'+side)
            hip = self.joint(v,'upperleg01.'+side)
            rotation = rot_to(ankle-hip, np.array([.046*sign,-1,.034]))
            movement = (v-hip) @ rotation.T + hip - v
            movement += self.foot[:,None]*((v-ankle)-(v-ankle) @ rotation.T)
            out += mask[:,None]*self.leg[:,None]*movement
        return out

    def prepare(self,sex):
        height = 178 if sex=='male' else 166
        result={}
        for style in ('regular','fit','thin','slim','relaxed','broad','full'):
            v = self.pose(self.shape(sex,style))
            v[:,1] -= v[:self.n,1].min()
            v *= height / v[:self.n,1].max()
            v[:,2] -= self.joint(v,'upperleg01.L')[2]
            if result:
                keep = smooth((v[:,1]/height-.825)/.045)
                v += keep[:,None]*(result['regular']-v)
            result[style] = v
        return result

    def parts(self,v):
        # Body and accessory geometry use the same head and axes in centimetres.
        ref = ('upperarm01.L','lowerarm01.L','wrist.L','upperleg01.L','lowerleg01.L','foot.L','eye.L')
        return {key:np.round(self.joint(v,bone),4).tolist()
                for key,bone in zip(('shoulder','elbow','wrist','hip','knee','ankle','eye'),ref)}

    def garments(self, sex, v):
        # Replace detail under permanent training shorts and the sports top with smooth fabric.
        points = v[:self.n].copy()
        h = points[:,1] / points[:,1].max()
        arm = self.arm[:self.n]
        under = smooth((h-.395)/.045)*smooth((.594-h)/.046)
        cover = np.zeros(len(points))
        if sex == 'female':
            cover = smooth((h-.684)/.036)*smooth((.811-h)/.038)*smooth((points[:,2]+2)/8)
        f = (1-arm) * np.maximum(under,cover)
        source = harmonic(self.q,points,.68*f,10)
        # Keep the volume of the larger garment panels while softening small folds.
        expanded = harmonic(self.q,source,.61*f,10)
        fitted = source + .88*(source-expanded)
        if sex == 'female':
            # The compression top forms one continuous panel. Fit it to the
            # rib cage and bridge small, densely tessellated protrusions.
            x,y,z = fitted.T
            mid = np.median(z[(abs(x)<4)&(y>116)&(y<122)&(z>6)])
            width = self.joint(v,'upperarm01.L')[0] / 16.6
            a = abs(x)/width
            panel = smooth((h-.679)/.03)*smooth((.798-h)/.036)*smooth((z-4.3)/4.6)*(1-arm)
            curve = mid - .112*(y-120) - .009*a*a - .14*np.maximum(0,a-8)**2
            curve += np.exp(-((y-121)/5.3)**2)*(1.36 + .95*np.exp(-((a-7.)/4.2)**2))
            fitted[:,2] += panel*(curve-z)
        return fitted


def sections(v, joints, edges, arm, male, midline):
    """Tape measurements of the unscaled mesh. Convex perimeter of an
    anatomical cross-section, perpendicular to each arm segment."""
    height = 178 if male else 166
    data = {}
    def measure(name, point, normal, mask):
        normal = normal/np.linalg.norm(normal)
        ds = (v-point) @ normal
        hit = (ds[edges[:,0]]>0) ^ (ds[edges[:,1]]>0)
        a,b = edges[hit & mask[edges[:,0]]].T
        p = v[a]+(v[b]-v[a])*(ds[a]/(ds[a]-ds[b]))[:,None]
        i = np.cross(normal,[0,0,1])
        i /= np.linalg.norm(i)
        j = np.cross(normal,i)
        local = np.stack((p@i,p@j),axis=-1)
        center = (local.max(0)+local.min(0))/2
        mid = center[0]*i+center[1]*j+float(np.dot(point,normal))*normal
        hull = ConvexHull(local)
        metrics = [hull.area,*mid]
        if name in ('waist','belly','chest'):
            # First two terms of the tape length under horizontal and
            # sagittal stretch (1-r, 1+r), used for volume redistribution.
            polygon = local[hull.vertices]
            d = polygon - np.roll(polygon,1,0)
            length = np.linalg.norm(d,axis=1)
            anisotropy = (d[:,1]**2-d[:,0]**2)/np.maximum(length**2,1e-10)
            metrics += [(length @ anisotropy)/hull.area,
                        .5*(length @ (1-anisotropy**2))/hull.area]
        data[name] = np.round(metrics,5).tolist()
    for label, h in [('neck',.866),('chest',.732 if male else .735),('waist',.625),
                     ('belly',.59),('hips',.49),('thigh',.415),('calf',.21),('ankle',.087)]:
        mask = arm<.5
        if h<.46:
            mask &= v[:,0]>0
        measure(label,np.array([0,height*h,0]),np.array([0.,1.,0.]),mask)
    for name,start,end,t in [('biceps','shoulder','elbow',.50),('forearm','elbow','wrist',.23),
                             ('wrist','elbow','wrist',.93)]:
        a,b = np.array(joints[start]),np.array(joints[end])
        measure(name,a+t*(b-a),b-a,(arm>.42)&(v[:,0]>0))
    shoulder = np.array(joints['shoulder'])
    data['shoulders'] = round(float(2*v[np.abs(v[:,1]-shoulder[1])<.9,0].max()),3)
    data['armLength'] = round(float(np.linalg.norm(joints['elbow']-shoulder) +
                                    np.linalg.norm(np.array(joints['wrist'])-joints['elbow'])),3)
    # Follow the same centre seam on every mesh. A proximity test can select
    # the inside of a touching thigh instead of the crotch on the full body.
    data['inseam'] = round(float(v[midline,1].min()),3)
    return data


def fit_shoe(pos, sex):
    # The source footwear references helper vertices outside the skinned
    # ankle. Register the sock to the shin after rotating into the A stance.
    t = smooth((pos[:,1]-7)/6)
    if sex == 'male':
        dx, dz = 1.94, .36*t
    else:
        dx, dz = 1.94-.48*t, .91*t
    pos[:,0] -= np.sign(pos[:,0])*dx
    pos[:,2] += dz
    return pos


def generate(base, pack, tmp):
    both = {s:base.prepare(s) for s in ('male','female')}
    uv_sub, quv_sub = subdivision(base.q_uv)
    topology_fields = topology(uv_sub @ base.uv[:uv_sub.shape[1]],base.qsub,quv_sub)
    parts = np.column_stack((base.arm,base.fore,base.leg,base.foot))
    topology_fields['parts'] = quant(base.sub @ parts[:base.n],255,'u1')
    edges = np.stack([base.qsub.ravel(),np.roll(base.qsub,1,1).ravel()],axis=-1)
    edges = edges[edges[:,0]<edges[:,1]]
    write_bin('surface',{},topology_fields)
    print('Mesh vertices',base.sub.shape,'with UV seams',len(topology_fields['vertex']))

    for sex, builds in both.items():
        key=sex[0]
        meta = {name:base.parts(v) for name,v in builds.items()}
        positions = {name:base.sub @ base.garments(sex,v) for name,v in builds.items()}
        midline = np.abs(positions['regular'][:,0])<.1
        for name,v in positions.items():
            meta[name]['size'] = sections(v,meta[name],edges,topology_fields['parts'][:,0]/255,sex=='male',midline)
        fields = {'regular':quant(positions['regular'],160,'<i2')}
        for name in positions:
            if name == 'regular':
                continue
            delta = positions[name]-positions['regular']
            precision = min(36,int(126.9/abs(delta).max()))
            assert precision>=10
            meta[name]['precision'] = precision
            fields[name] = quant(delta,precision,'i1')
            print(key,name,'change range',delta.min().round(1),delta.max().round(1))
        write_bin('body-'+key,meta,fields)
        if tmp:
            skin = f'skins/young_caucasian_{sex}/young_lightskinned_{sex}_diffuse.png'
            (tmp/('skin-'+key+'.png')).write_bytes(pack.read(skin))
    for label, src in EXTRAS.items():
        fields = {}
        for sex, builds in both.items():
            pos,uv,faces,uvs = obj_attachment(pack,src,builds['regular'])
            if label=='runners':
                pos = fit_shoe(pos,sex)
                for name in builds:
                    if name == 'regular':
                        continue
                    fitted = fit_shoe(obj_attachment(pack,src,builds[name])[0],sex)
                    fields[sex[0]+'_'+name] = quant(fitted,160,'<i2')
            fields[sex[0]] = quant(pos,160,'<i2')
        fields.update(topology(uv,faces,uvs))
        write_bin(label,{},fields)
        if tmp:
            texture = 'eyes/materials/grey_eye.png' if label=='eye' else next(
                path for path in pack.namelist() if path.startswith(src+'/') and path.endswith('.png') and 'normal' not in path)
            (tmp/(label+'.png')).write_bytes(pack.read(texture))
    # The blue edition shares the same geometry and UVs.
    if tmp:
        (tmp/'high.png').write_bytes(pack.read('clothes/shoes06/shoes06_diffuse.png'))


if __name__ == '__main__':
    args = argparse.ArgumentParser()
    args.add_argument('data',type=Path)
    args.add_argument('assets',type=Path)
    args.add_argument('texture_dir',type=Path)
    a = args.parse_args()
    DEST.mkdir(parents=True,exist_ok=True)
    a.texture_dir.mkdir(parents=True,exist_ok=True)
    with ZipFile(a.assets) as pack:
        generate(Base(a.data),pack,a.texture_dir)
