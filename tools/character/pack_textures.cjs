// Optional offline texture conversion. Sharp is used on the authoring machine only.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const dir = path.resolve(__dirname,'../../assets/character');
const source = process.argv[2];
const { readGeometry } = require('../../js/character/assets.js');
function load(name) {
  const b = fs.readFileSync(path.join(dir,name+'.bin'));
  return readGeometry(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
}
const {vertex,uv,tri,parts} = load('surface');

function raster(x,y,z,indices,width,depth,mask) {
  for (let t=0;t<indices.length;t+=3) {
    if (mask && !mask[t/3]) continue;
    const a=indices[t],b=indices[t+1],c=indices[t+2];
    const ax=x[a],ay=y[a],bx=x[b],by=y[b],cx=x[c],cy=y[c];
    const dx=bx-ax,dy=by-ay,ex=cx-ax,ey=cy-ay;
    const det=dx*ey-dy*ex;
    if (Math.abs(det)<.00001) continue;
    const left=Math.max(0,Math.floor(Math.min(ax,bx,cx)));
    const right=Math.min(width-1,Math.ceil(Math.max(ax,bx,cx)));
    const top=Math.max(0,Math.floor(Math.min(ay,by,cy)));
    const bottom=Math.min(width-1,Math.ceil(Math.max(ay,by,cy)));
    for (let v=top;v<=bottom;v++) {
      let i=v*width+left;
      for (let u=left;u<=right;u++,i++) {
        const s=((u-ax)*ey-(v-ay)*ex)/det;
        const q=((v-ay)*dx-(u-ax)*dy)/det;
        if (s>=0 && q>=0 && s+q<=1) {
          const d=z[a]+(z[b]-z[a])*s+(z[c]-z[a])*q;
          if (d>depth[i]) depth[i]=d;
        }
      }
    }
  }
}

function coverFabric(data, width, body, female, channels) {
  // The atlas omits the body texture beneath permanent sportswear panels.
  const x=new Float32Array(vertex.length), y=new Float32Array(x.length), z=new Float32Array(x.length).fill(1);
  const mask=new Uint8Array(tri.length/3);
  const height=female?166:178;
  for (let i=0;i<vertex.length;i++) {
    x[i]=uv[i*2]/65535*(width-1);
    y[i]=(1-uv[i*2+1]/65535)*(width-1);
  }
  for (let t=0;t<tri.length;t+=3) {
    const k=vertex[tri[t]], h=body[k*3+1]/160/height;
    if (parts[k*4]<105 && ((h>.448 && h<.54) || (female && h>.704 && h<.777))) mask[t/3]=1;
  }
  const cover=new Float32Array(width*width);
  raster(x,y,z,tri,width,cover,mask);
  for (let i=0;i<cover.length;i++) if (cover[i]) {
    const k=i*channels;
    data[k]=211; data[k+1]=160; data[k+2]=133;
  }
}

// Cosine-weighted sky visibility from a deterministic set of parallel depth maps.
function occlusion(model, sex) {
  const n=model.regular.length/3, p=new Float32Array(n*3);
  const normal=new Float32Array(p.length), triangles=new Uint16Array(tri.length);
  for (let i=0;i<p.length;i++) p[i]=model.regular[i]/160+.65*model.fit[i]/36;
  for (let i=1;i<p.length;i+=3) p[i]-=86;
  for (let t=0;t<tri.length;t+=3) {
    const a=vertex[tri[t]]*3,b=vertex[tri[t+1]]*3,c=vertex[tri[t+2]]*3;
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
    const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
    for (let j=0;j<3;j++) {
      const k=vertex[tri[t+j]]*3;
      triangles[t+j]=k/3;
      normal[k]+=y*w-z*v;
      normal[k+1]+=z*u-x*w;
      normal[k+2]+=x*v-y*u;
    }
  }
  const x=new Float32Array(n),y=new Float32Array(n),z=new Float32Array(n);
  const sum=new Float32Array(n),vis=new Float32Array(n);
  const width=1408, depth=new Float32Array(width*width);
  const count=140;
  for (let ray=0; ray<count;ray++) {
    const h=(ray+.5)/count*2-1;
    const cos=Math.cos(ray*2.39996323),sin=Math.sin(ray*2.39996323),r=Math.sqrt(1-h*h);
    depth.fill(-500);
    for(let i=0;i<n;i++) {
      const j=i*3, px=p[j],py=p[j+1],pz=p[j+2];
      x[i]=(px*cos-pz*sin)*6.8+width/2;
      y[i]=(-px*sin*h+r*py-pz*cos*h)*6.8+width/2;
      z[i]=px*sin*r+py*h+pz*cos*r;
    }
    raster(x,y,z,triangles,width,depth);
    for(let i=0;i<n;i++) {
      const j=i*3;
      const weight=normal[j]*sin*r+normal[j+1]*h+normal[j+2]*cos*r;
      if (weight<=0) continue;
      sum[i]+=weight;
      const gap=depth[Math.round(y[i])*width+Math.round(x[i])]-z[i];
      vis[i]+=weight*(gap<.22?1:Math.min(.7,gap/44));
    }
  }
  const out=Uint8Array.from(vis,(v,i)=>Math.round(255*Math.min(1,v/Math.max(sum[i],1e-8))));
  fs.writeFileSync(path.join(dir,'ao-'+sex+'.bin'),out);
}

async function prepare() {
  for (const f of fs.readdirSync(source).filter(s=>s.endsWith('.png'))) {
    const key=f.slice(0,-4), skin=key.startsWith('skin-'), image=sharp(path.join(source,f));
    const {data,info}=await image.raw().toBuffer({resolveWithObject:true});
    if (skin) {
      const sex=key.slice(-1), body=load('body-'+sex);
      coverFabric(data,info.width,body.regular,sex==='f',info.channels);
      if (!process.argv.includes('--no-ao')) occlusion(body,sex);
    }
    const width=skin?2048:['eye','brow','lash','runners','high'].includes(key)?512:768;
    const file=path.join(dir,key+'.webp');
    await sharp(data,{raw:info}).resize(width).webp({quality:skin?91:82,alphaQuality:76,effort:5}).toFile(file);
    console.log(key,Math.round(fs.statSync(file).size/1024),'KiB');
  }
}
prepare().catch(e=>{console.error(e);process.exitCode=1;});
