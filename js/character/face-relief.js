// The network returns image coordinates and relative depth, not a scan in
// centimetres. Register both clouds in the same anatomical coordinate frame.
// Keep the original camera coordinates for the photographic material.
const boundedDepth=(x,b)=>Math.max(-b,Math.min(b,x));
const dotFace=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const crossFace=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const faceDelta=(a,b)=>a.map((v,i)=>v-b[i]);
const faceDirection=a=>a.map(v=>v/Math.max(.00001,Math.hypot(...a)));

function registration(points,photo) {
  const p=Array.from({length:468},(_,i)=>[points[3*i],points[3*i+1]*(photo?-1:1),points[3*i+2]*(photo?-1:1)]);
  const mean=(...ids)=>[0,1,2].map(k=>ids.reduce((sum,id)=>sum+p[id][k],0)/ids.length);
  // Eye corners keep a blink or a sideways gaze from moving the whole head.
  const center=mean(33,133,263,362);
  const x=faceDirection(faceDelta(mean(263,362,454,356,323,345),mean(33,133,234,127,93,116)));
  const vertical=faceDelta(mean(10,109,338,151),mean(152,148,377,175));
  const z=faceDirection(crossFace(x,vertical)), y=crossFace(z,x);
  const axes=[x,y,z];
  const local=p.map(pt=>axes.map(axis=>dotFace(axis,faceDelta(pt,center))));
  return {local,axes,center};
}

export function registerPortrait(points,ref) {
  const {local}=registration(points,true), base=registration(ref,false);
  const size=(cloud,a,b)=>Math.max(.001,Math.hypot(...faceDelta(cloud[a],cloud[b])));
  const ratio=(a,b)=>size(base.local,a,b)/size(local,a,b);
  const scale=ratio(234,454)*.52+ratio(10,152)*.36+ratio(33,263)*.12;
  // Use the reference frame's orientation, including its nonzero eye offset.
  return local.map(p=>base.center.map((v,i)=>v+scale*(
    p[0]*base.axes[0][i]+p[1]*base.axes[1][i]+p[2]*base.axes[2][i])));
}

// Relative z in a single frontal photo is strongly regularised. Supplement
// its local relief with bounded estimates from visible proportions. These
// are priors, superseded by measurements when a side photo is supplied.
export function portraitField(points,ref) {
  const cloud=registerPortrait(points,ref);
  const delta=(id,k)=>cloud[id][k]-ref[id*3+k];
  const width=(a,b)=>boundedDepth(delta(b,0)-delta(a,0),1.25);
  const length=(a,b)=>boundedDepth(delta(a,1)-delta(b,1),1.1);
  const noseLength=length(168,2), nostrils=width(98,327);
  const noseTip=boundedDepth(.52*noseLength-.32*nostrils+.34*length(4,2),.65);
  const ridge=boundedDepth(.31*noseLength-.25*width(193,417),.42);
  const upper=boundedDepth(.94*length(0,13),.4);
  const lower=boundedDepth(.9*length(14,17),.47);
  const chin=boundedDepth(.39*length(17,152)+.35*width(149,378),.54);
  const orbital=boundedDepth(.38*(length(159,145)+length(386,374)),.32);
  // Bin in the reference plane so a vertex only visits nearby controls.
  // Exclude the movable iris from the deformation of the orbit.
  const rows=new Map();
  for(let id=0;id<cloud.length;id++) {
    const x=ref[3*id], y=ref[3*id+1];
    const pt={x,y,dx:boundedDepth(delta(id,0),1.25),dy:boundedDepth(delta(id,1),1.45),dz:boundedDepth(delta(id,2),1.12)};
    for(let j=Math.floor(y-3.5);j<=Math.floor(y+3.5);j++) {
      if(!rows.has(j)) rows.set(j,[]);
      rows.get(j).push(pt);
    }
  }
  const bell=(a,b)=>Math.exp(-a*a-b*b);
  return (x,y,z)=>{
    const ax=Math.abs(x);
    let sum=0,dx=0,dy=0,dz=0;
    for(const pt of rows.get(Math.floor(y))||[]) {
      const a=x-pt.x,b=y-pt.y,r=a*a+b*b;
      if(r>=12.25) continue;
      const t=(1-r/12.25)/(r+.39), w=t*t;
      dx+=w*pt.dx; dy+=w*pt.dy; dz+=w*pt.dz; sum+=w;
    }
    const inv=1/(sum+.015);
    const eye=bell((ax-3.1)/1.9,y/1.26);
    const tip=bell(x/1.5,(y-ref[4*3+1])/1.44);
    const bridge=bell(x/1.2,(y-ref[197*3+1])/1.74);
    const mouth=bell(x/2.5,0);
    const extra=tip*noseTip+bridge*ridge+eye*orbital+
      mouth*(upper*bell(0,(y-ref[0*3+1])/.85)+lower*bell(0,(y-ref[17*3+1])/.88))+
      chin*bell(x/3.5,(y-ref[199*3+1]-.65)/2.3);
    // Keep lips, lids and their surrounding skin continuous. Pull less
    // strongly on the recessed surfaces inside the mouth and behind eyes.
    const relief=.35+.65*Math.max(0,Math.min(1,(z+.5)/2));
    return [boundedDepth(dx*inv*1.09,1.3),boundedDepth(dy*inv,1.32),
      boundedDepth(dz*inv*1.15+extra*relief,1.18)];
  };
}

// Actual surface extrema in head-local cm, measured on the two neutral
// meshes. The network's z origin is different from the cornea's surface.
// Compute corrections against the frontal prediction, not the neutral mesh,
// so a second view replaces uncertain depth instead of adding it twice.
export function refineProfile(field,model,side) {
  const anchors=model==='m'
    ? [[.03,2.35],[-2,3.48],[-4,4.62],[-6.49,3.42],[-7.81,2.83],[-9.92,2.45]]
    : [[.68,3.05],[-1.28,3.96],[-2.83,4.87],[-5.46,3.73],[-6.83,3.08],[-8.75,2.41]];
  const eyes=[field(-3.05,0,1.74),field(3.05,0,1.74)];
  // The visible centre of the iris in a side view is slightly recessed
  // from the foremost vertex of the eyeball.
  const eyeY=(eyes[0][1]+eyes[1][1])*.5, eyeZ=1.47+(eyes[0][2]+eyes[1][2])*.5;
  const auto=anchors.map(([y,z])=>field(0,y,z));
  const span=eyeY-anchors[5][0]-auto[5][1];
  const depth=anchors.map(([,z],i)=>boundedDepth(eyeZ+span*side[i]-z-auto[i][2],i===5?1.36:1.04));
  // Limit changes in slope at the lip seam and at the bridge.
  const lips=(depth[3]+depth[4])*.5;
  for(const i of [3,4]) depth[i]=lips+boundedDepth(depth[i]-lips,.25);
  const mid=(depth[0]+depth[2])*.5;
  depth[1]=mid+boundedDepth(depth[1]-mid,.48);
  const noseY=boundedDepth(eyeY-side[6]*span-anchors[2][0]-auto[2][1],.58);
  const lipY=boundedDepth(eyeY-side[7]*span-(anchors[3][0]+auto[3][1]+anchors[4][0]+auto[4][1])*.5,.48);
  const vertical=[0,noseY*.5,noseY,lipY,lipY,0];
  const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  return (x,y,z)=>{
    const move=field(x,y,z);
    if(y>4 || y< -14 || z< -2 || Math.abs(x)>5) return move;
    let j=1;
    while(j<5 && y<anchors[j][0]) j++;
    const t=smooth((anchors[j-1][0]-y)/(anchors[j-1][0]-anchors[j][0]));
    const blend=a=>a[j-1]+t*(a[j]-a[j-1]);
    const jaw=smooth((-y-4)/5);
    const weight=smooth((2.35+2.6*jaw-Math.abs(x))/(1.59+1.6*jaw))*
      smooth((z+1.6)/(3.5-.85*jaw))*smooth((4-y)/3.3)*smooth((y+14)/3.7);
    move[1]+=weight*blend(vertical);
    move[2]+=weight*blend(depth);
    return move;
  };
}
