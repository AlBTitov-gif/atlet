// Turn a fitted crop into a diffuse material. Lighting in the camera image
// should not stay fixed on one cheek when the head turns in the studio.
const faceMaterials=new WeakMap();
function channels(hex) {
  return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
}
function smoothBand(a,b,v) {
  const x=Math.max(0,Math.min(1,(v-a)/(b-a)));
  return x*x*(3-2*x);
}

// Estimate the slow variation of illumination and colour cast on a coarse
// grid. Dark eyebrows, beard and bright highlights should not brighten or
// discolour the surrounding skin. The measured tone serves as a weak prior.
export function faceLighting(pixels,side,span,tone) {
  const count=side*side;
  const weight=new Float32Array(count);
  const mean=.29*tone[0]+.57*tone[1]+.14*tone[2];
  const sigma=Math.max(1.5,span*side*.108);
  const radius=Math.ceil(sigma*2.7);
  const kernel=Array.from({length:radius+1},(_,x)=>Math.exp(-.5*(x/sigma)**2));
  for(let i=0;i<count;i++) {
    const p=i*4,r=pixels[p],g=pixels[p+1],b=pixels[p+2];
    const value=(.29*r+.57*g+.14*b)/Math.max(1,mean);
    const cast=(Math.abs(r-tone[0]*value)+Math.abs(b-tone[2]*value))/Math.max(45,g);
    weight[i]=smoothBand(.35,.76,value)*smoothBand(1.72,1.25,value)*smoothBand(.69,.15,cast);
  }
  // Separable convolution of weighted RGB and confidence, normalized once.
  const horizontal=new Float32Array(count*4);
  const light=new Float32Array(count*3);
  const prior=sigma*sigma*.14;
  for(let y=0;y<side;y++) for(let x=0;x<side;x++) {
    const o=(y*side+x)*4;
    for(let i=Math.max(0,x-radius);i<=Math.min(side-1,x+radius);i++) {
      const j=y*side+i,k=weight[j]*kernel[Math.abs(x-i)];
      for(let c=0;c<3;c++) horizontal[o+c]+=k*pixels[j*4+c];
      horizontal[o+3]+=k;
    }
  }
  for(let y=0;y<side;y++) for(let x=0;x<side;x++) {
    const o=(y*side+x)*3;
    let total=prior;
    for(let j=Math.max(0,y-radius);j<=Math.min(side-1,y+radius);j++) {
      const i=(j*side+x)*4,k=kernel[Math.abs(y-j)];
      for(let c=0;c<3;c++) light[o+c]+=k*horizontal[i+c];
      total+=k*horizontal[i+3];
    }
    for(let c=0;c<3;c++) light[o+c]=(light[o+c]+tone[c]*prior)/total;
  }
  return light;
}

function eyeZone(points,id,outer,inner) {
  const dx=points[outer*3]-points[inner*3],dy=points[outer*3+1]-points[inner*3+1];
  const width=Math.max(.02,Math.hypot(dx,dy));
  return {x:points[id*3],y:points[id*3+1],rx:width*.62,ry:width*.31};
}

export function balanceFace(pixels,width,height,points,tone,target,light,side) {
  const left=eyeZone(points,468,33,133),right=eyeZone(points,473,263,362);
  const mid=(left.x+right.x)*.5;
  const mouthX=(points[61*3]+points[291*3])*.5,mouthY=points[13*3+1];
  const mouthWidth=Math.max(.02,points[291*3]-points[61*3]);
  const delta=new Float32Array(3);
  for(let y=0;y<height;y++) {
    const v=(y+.5)/height;
    const gy=Math.max(0,Math.min(side-1.001,v*side-.5)),iy=Math.floor(gy),ty=gy-iy;
    for(let x=0;x<width;x++) {
      const u=(x+.5)/width;
      const e=u<mid?left:right;
      const eye=smoothBand(1,.43,((u-e.x)/e.rx)**2+((v-e.y)/e.ry)**2);
      const lips=smoothBand(.42,.13,((u-mouthX)**2+5*(v-mouthY)**2)/(mouthWidth**2));
      const gx=Math.max(0,Math.min(side-1.001,u*side-.5)),ix=Math.floor(gx),tx=gx-ix;
      const o=(iy*side+ix)*3,p=(y*width+x)*4;
      for(let c=0;c<3;c++) {
        const a=o+c,b=a+side*3;
        const local=(light[a]*(1-tx)+light[a+3]*tx)*(1-ty)+(light[b]*(1-tx)+light[b+3]*tx)*ty;
        const ref=Math.max(12,.87*local+.13*tone[c]);
        delta[c]=pixels[p+c]/ref-1;
      }
      // Preserve pore and hair detail while damping yellow/blue camera casts.
      // Keep more of the original chroma around the lips.
      const level=.29*delta[0]+.57*delta[1]+.14*delta[2];
      const chroma=.61+.37*lips;
      for(let c=0;c<3;c++) {
        const original=pixels[p+c];
        const diff=level+(delta[c]-level)*chroma;
        const contrast=diff<0?target[c]*.98:Math.min(target[c],(276-target[c])*1.34);
        const corrected=target[c]*.99+diff*contrast;
        pixels[p+c]=corrected+(original-corrected)*eye;
      }
    }
  }
}

export function faceMaterial(face,skin) {
  const {image,points}=face;
  // A comparison can show the same portrait with two different skin tones.
  // Cache only those two, so rotation does not rebalance every single frame.
  const key=face.tone+skin;
  const materials=faceMaterials.get(image) || new Map();
  if(materials.has(key)) return materials.get(key);
  const tone=channels(face.tone);
  const canvas=document.createElement('canvas'),side=56;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  canvas.width=canvas.height=side;
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,0,0,side,side);
  const sample=ctx.getImageData(0,0,side,side);
  const light=faceLighting(sample.data,side,points[454*3]-points[234*3],tone);
  const ratio=Math.min(1,768/Math.max(image.width,image.height));
  const width=Math.max(1,Math.round(image.width*ratio)),height=Math.max(1,Math.round(image.height*ratio));
  canvas.width=width;
  canvas.height=height;
  ctx.drawImage(image,0,0,width,height);
  const frame=ctx.getImageData(0,0,width,height);
  balanceFace(frame.data,width,height,points,tone,channels(skin),light,side);
  ctx.putImageData(frame,0,0);
  if(materials.size>=2) materials.delete(materials.keys().next().value);
  materials.set(key,canvas);
  faceMaterials.set(image,materials);
  return canvas;
}
