// Rims follow a superellipse. The temples, bridge and curved lenses are actual
// geometry, so the far lens and the ends of the arms are occluded on turns.
export function makeEyewear(c,transform) {
  const {headScale,joints,height,base}=transform;
  const eyeY=height+(joints.eye[1]-base)*headScale;
  const eyeZ=joints.eye[2]*height/base;
  const dark=c.glasses==='dark';
  const frame={pos:[],tri:[]}, lens={pos:[],tri:[]};
  const width=1+c.features.faceWidth*.00092;
  const offset=(c.model==='f'?4.14:3.85)+c.features.noseDepth*.003;
  const front=x=>offset-x*x*.035;
  function add(mesh,x,y,z) {
    mesh.pos.push(x*headScale,eyeY+y*headScale,eyeZ+z*headScale);
    return mesh.pos.length/3-1;
  }
  function tube(line,r,side=false) {
    const start=frame.pos.length/3;
    const steps=8;
    for(let i=0;i<line.length;i++) {
      const [x,y,z]=line[i],a=line[Math.max(0,i-1)],b=line[Math.min(i+1,line.length-1)];
      const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
      const length=Math.hypot(dx,dy,dz);
      const ox=side?-dz:dy, oy=side?0:-dx, oz=side?dx:0;
      const k=r/Math.hypot(ox,oy,oz);
      for(let j=0;j<steps;j++) {
        const angle=j*2*Math.PI/steps, u=k*Math.cos(angle),v=k*Math.sin(angle)/length;
        add(frame,x+u*ox+v*(dy*oz-dz*oy),y+u*oy+v*(dz*ox-dx*oz),z+u*oz+v*(dx*oy-dy*ox));
        if(i>0) {
          const left=start+i*steps+j,right=start+i*steps+(j+1)%steps;
          frame.tri.push(left-steps,right-steps,right,right,left,left-steps);
        }
      }
    }
  }
  for(const sign of [-1,1]) {
    const line=[];
    const x0=3.63*width;
    const center=add(lens,sign*x0,-.24,front(x0)+.07);
    for(let i=0;i<=64;i++) {
      const t=i*Math.PI/32;
      const pow=x=>Math.sign(x)*Math.abs(x)**(dark?.61:.75);
      const u=pow(Math.cos(t)),v=pow(Math.sin(t));
      const x=x0+(2.65+.14*v)*u*width;
      const y=(dark?2.16:1.93)*v+.12*u-.27;
      const z=front(x)+y*.042;
      line.push([sign*x,y,z]);
      const k=add(lens,sign*x,y,z-.025);
      if(i) lens.tri.push(center,k-1,k);
    }
    tube(line,dark?.177:.105);
    const side=sign*6.28*width;
    tube([[side,.52,front(side)],[side*1.092,.55,front(side)-.2],
      [side*1.14,.6,1],[sign*(7.88+(width-1)*5),.56,-4.8],[sign*7.72,.44,-8.8],
      [sign*7.54,-.54,-10.9]],dark?.19:.14,true);
  }
  tube(Array.from({length:15},(_,i)=>{
    const x=(i/7-1)*1.06*width;
    return [x,.51-.34*x*x,offset+.38-.33*x*x];
  }),dark?.2:.115);
  return [frame,lens].map(({pos,tri})=>({
    positions:new Float32Array(pos), vertex:Uint16Array.from({length:pos.length/3},(_,i)=>i),
    tri:new Uint16Array(tri), uv:new Uint16Array(pos.length/3*2),
  }));
}
