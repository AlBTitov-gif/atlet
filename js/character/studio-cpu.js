// Orthographic fallback for WebViews and devices without a WebGL2 context.
// Render the same triangles with a depth buffer, UVs and fitted portrait.
// No canvas readback from a GL context or third-party renderer is required.
import { studioPalette,vertexFloats } from './palette.js';

const bitmapPixels=new WeakMap();
function materialPixels(source) {
  if(!source) return null;
  if(bitmapPixels.has(source)) return bitmapPixels.get(source);
  const c=document.createElement('canvas');
  const scale=Math.min(1,1024/source.width);
  c.width=Math.floor(source.width*scale);
  c.height=Math.floor(source.height*scale);
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(source,0,0,c.width,c.height);
  const image=ctx.getImageData(0,0,c.width,c.height);
  bitmapPixels.set(source,image);
  c.width=c.height=1;
  return image;
}
function pixelOffset(image,u,v) {
  const x=Math.min(image.width-1,Math.max(0,Math.floor(u*image.width)));
  const y=Math.min(image.height-1,Math.max(0,Math.floor(v*image.height)));
  return (x+y*image.width)*4;
}
function unitColor(v) { return Math.min(1,Math.max(0,v)); }

function irisWeight(p,u,v) {
  const d=Math.hypot(u-p[0],v-p[1])/p[2];
  return unitColor((d-.22)*6)*unitColor((1-d)*6);
}

function loadChannel(heat,start,split,channel) {
  return heat[start+channel]*(1-split)+heat[start+4+channel]*split;
}

function inkAt(heat,frontBand,backBand,depth,out) {
  const fi=Math.max(0,Math.min(5,Math.floor(frontBand)));
  const bi=Math.max(0,Math.min(5,Math.floor(backBand)));
  const ft=unitColor((frontBand-fi-.435)/.13);
  const bt=unitColor((backBand-bi-.435)/.13);
  const side=unitColor(.5+depth/.92);
  for(let i=0;i<4;i++) {
    out[i]=loadChannel(heat,fi*4,ft,i)*side+loadChannel(heat,bi*4+28,bt,i)*(1-side);
  }
}

function rasterPiece(part,scene,view,frame,depth,style) {
  const {indices,attributes}=part.mesh, piece=part.piece;
  const bitmap=materialPixels(part.image), portrait=materialPixels(scene.face?.image);
  const detail=materialPixels(scene.detail);
  const relaxed=materialPixels(scene.natural);
  const beard=materialPixels(scene.facialHair);
  const texture=bitmap?.data,face=portrait?.data;
  const {width,height,data}=frame;
  const cos=Math.cos(view.angle*Math.PI/180),sin=-Math.sin(view.angle*Math.PI/180);
  const scale=height/view.span;
  const {skin,hair,iris,shirt,shortsColor,likeness,female,heat}=style;
  const neutral=female?[.817,.637,.532]:[.864,.659,.548];
  const bright=unitColor((hair[0]*.33+hair[1]*.51+hair[2]*.16-.38)/.46);
  const points=new Float32Array(attributes);
  const ink=new Float32Array(4);
  // Positions, vertex lighting, UVs, local coordinates and article cut.
  for(let i=0;i<points.length;i+=vertexFloats) {
    const x=attributes[i],z=attributes[i+2]-view.pivot;
    points[i]=width/2+(x*cos+z*sin-(view.pan||0))*scale;
    points[i+1]=height/2+(view.center-attributes[i+1])*scale;
    points[i+2]=z*cos-x*sin;
    let nx=attributes[i+3]*cos+attributes[i+5]*sin;
    let ny=attributes[i+4],nz=attributes[i+5]*cos-attributes[i+3]*sin;
    if(piece>=2 && nz<0) { nx=-nx;ny=-ny;nz=-nz; }
    const light=unitColor((-.48*nx+.72*ny+.50*nz+.25)*.8);
    const fill=unitColor(.695*nx+.31*ny+.65*nz);
    const rim=unitColor(.86*nx+.43*ny-.29*nz);
    const edge=(1-Math.abs(nz))**3;
    const visibility=Math.max(.13,attributes[i+14]);
    points[i+3]=(.34+.61*light+.17*fill+.063*Math.abs(ny))*(.4+.6*visibility);
    points[i+4]=.185*rim**3+.08*edge*Math.max(0,.67+ny)+.05*unitColor(-.31*nx+.43*ny+.849*nz)**34;
  }
  for(let t=0;t<indices.length;t+=3) {
    const a=indices[t]*vertexFloats,b=indices[t+1]*vertexFloats,c=indices[t+2]*vertexFloats;
    const x0=points[a],y0=points[a+1],x1=points[b],y1=points[b+1],x2=points[c],y2=points[c+1];
    const left=Math.max(0,Math.ceil(Math.min(x0,x1,x2))), right=Math.min(width-1,Math.floor(Math.max(x0,x1,x2)));
    if(left>right) continue;
    const top=Math.max(0,Math.ceil(Math.min(y0,y1,y2))),bottom=Math.min(height-1,Math.floor(Math.max(y0,y1,y2)));
    if(top>bottom) continue;
    const ax=x1-x0,ay=y1-y0,bx=x2-x0,by=y2-y0;
    const det=ax*by-ay*bx;
    if(Math.abs(det)<.00001) continue;
    const dx=by/det,dy=-bx/det,ex=-ay/det,ey=ax/det;
    for(let py=top;py<=bottom;py++) {
      let u=dx*(left-x0)+dy*(py-y0),v=ex*(left-x0)+ey*(py-y0);
      for(let px=left,index=py*width+px;px<=right;px++,u+=dx,v+=ex,index++) {
        const w=1-u-v;
        if(w<-.00001 || u<-.00001 || v<-.00001) continue;
        const d=w*points[a+2]+u*points[b+2]+v*points[c+2];
        if(depth[index]>d) continue;
        let light=w*points[a+3]+u*points[b+3]+v*points[c+3];
        const spec=w*points[a+4]+u*points[b+4]+v*points[c+4];
        const tx=w*points[a+6]+u*points[b+6]+v*points[c+6];
        const ty=1-(w*points[a+7]+u*points[b+7]+v*points[c+7]);
        const pos=bitmap?pixelOffset(bitmap,tx,ty):0;
        const out=index*4;
        let r,g,blue,alpha=1,dressed=false;
        if(piece===0 || piece===1) {
          const X=w*points[a+8]+u*points[b+8]+v*points[c+8],x=Math.abs(X);
          const y=w*points[a+9]+u*points[b+9]+v*points[c+9];
          const z=w*points[a+10]+u*points[b+10]+v*points[c+10];
          const arm=w*points[a+12]+u*points[b+12]+v*points[c+12];
          if(piece===0) {
            if(style.shoes && y<.082) continue;
            const length=w*points[a+11]+u*points[b+11]+v*points[c+11];
            const collar=Math.min(.854,.835-.034*unitColor(z/8)+.0023*x);
            const end=.562+.015*female+.005*unitColor(x/16);
            const cut=style.kit===0?.684:.546;
            const sleeve=style.kit===2?(length<.46 || arm<.42):(arm<.33 && x<12.5+83*(.834-y));
            if((style.kit || female) && y>cut && y<collar && (sleeve || (female && y<.79 && arm<.18))) {
              dressed=true;
              const color=style.kit===3 && Math.abs(y-X*.0019-.737)<.027?shortsColor:shirt;
              const edge=y>collar-.008 || y<cut+.015?.67:1;
              r=color[0]*edge;g=color[1]*edge;blue=color[2]*edge;
            } else if(arm<.51 && y>style.hem && y<end) {
              dressed=true;
              const color=x>12 && Math.abs(z-2.1)<1?shirt:shortsColor;
              const edge=y>end-.024?.58:1;
              r=color[0]*edge;g=color[1]*edge;blue=color[2]*edge;
            } else {
              r=texture[pos]*skin[0]/(255*neutral[0]);
              g=texture[pos+1]*skin[1]/(255*neutral[1]);
              blue=texture[pos+2]*skin[2]/(255*neutral[2]);
              if(y>.016 && y<.884) {
                const nz=w*attributes[a+24]+u*attributes[b+24]+v*attributes[c+24];
                const nu=w*attributes[a+22]+u*attributes[b+22]+v*attributes[c+22];
                const nv=w*attributes[a+23]+u*attributes[b+23]+v*attributes[c+23];
                const texel=pixelOffset(relaxed,nz>0?nu:1-nu,nv);
                const rgb=relaxed.data;
                const level=(rgb[texel]*.29+rgb[texel+1]*.57+rgb[texel+2]*.14)/255;
                const skinArea=unitColor((rgb[texel]-rgb[texel+2]-12)/32)*unitColor((level-.16)*8);
                const seam=arm>.21?1:y<.49?unitColor((.434-y)*30):unitColor((y-.567-.014*female)*40)*
                  (female && y<.76?unitColor((.68-y)*30):1);
                const mask=skinArea*unitColor((Math.abs(nz)-.04)*1.8)*unitColor((y-.02)*20)*unitColor((.845-y)*21)*
                  seam*.95*(1-.93*unitColor((style.definition-.54)/.42));
                const shade=Math.max(.55,Math.min(1.3,1.03+1.35*(level-.596-.098*unitColor((y-.3)/.47))));
                r+=(skin[0]*shade-r)*mask;
                g+=(skin[1]*shade-g)*mask;
                blue+=(skin[2]*shade-blue)*mask;
                light+=(.93-light)*mask*.39;
                const facing=w*attributes[a+21]+u*attributes[b+21]+v*attributes[c+21];
                const sx=w*attributes[a+19]+u*attributes[b+19]+v*attributes[c+19];
                const sy=w*attributes[a+20]+u*attributes[b+20]+v*attributes[c+20];
                const offset=pixelOffset(detail,facing>0?sx:1-sx,sy);
                const ref=detail.data;
                const l=(ref[offset]*.29+ref[offset+1]*.57+ref[offset+2]*.14)/255;
                const valid=unitColor((ref[offset]-ref[offset+2]-8)/32)*unitColor((l-.16)*8);
                const pose=unitColor((Math.abs(facing)-.03)*2)*unitColor((y-.016)*27)*unitColor((.845-y)*21);
                const muscle=style.definition*(1-.23*female);
                const weight=pose*valid*(length>1.86?.27+.2*muscle:muscle*(.32+.68*unitColor((muscle-.15)/.49)));
                const refLight=.572+.088*unitColor((y-.59)/.23);
                const lum=Math.max(.56,Math.min(1.37,1+.944*(l/refLight-1)));
                r+=(skin[0]*lum-r)*weight;
                g+=(skin[1]*lum-g)*weight;
                blue+=(skin[2]*lum-blue)*weight;
                light+=(.93-light)*weight*.45;
              }
            }
          } else {
            if(texture[pos+3]<128) continue;
            const l=texture[pos+1]/255;
            r=l>.55?l:iris[0]*l*2.15;
            g=l>.55?l:iris[1]*l*2.15;
            blue=l>.55?l:iris[2]*l*2.15;
          }
          const weight=likeness*(w*attributes[a+18]+u*attributes[b+18]+v*attributes[c+18]);
          if(face && weight>.002) {
            const s=w*attributes[a+16]+u*attributes[b+16]+v*attributes[c+16];
            const q=w*attributes[a+17]+u*attributes[b+17]+v*attributes[c+17];
            const k=pixelOffset(portrait,s,q);
            const l=face[k+1]/255;
            const mask=style.eyeTint?Math.max(irisWeight(style.leftIris,s,q),irisWeight(style.rightIris,s,q))*unitColor((.8-l)*5):0;
            const mix=(1-mask)*weight/255;
            r=(1-weight)*r+mix*face[k]+iris[0]*mask*weight*(.34+1.85*l);
            g=(1-weight)*g+mix*face[k+1]+iris[1]*mask*weight*(.34+1.85*l);
            blue=(1-weight)*blue+mix*face[k+2]+iris[2]*mask*weight*(.34+1.85*l);
            light+=(.94-light)*weight*(piece===1 ? .65 : .34);
          }
          if(piece===0 && style.beard && y>.858 && y<.939 && z+female*3.86>5) {
            const h=(y-(female?.9336:.9381))*(female?166:178);
            const mouth=unitColor((Math.hypot(x/3,(h+7.13-.65*female)/1.26)-.74)*3);
            const line=unitColor((-5.8+.094*x*x-h)*.56);
            const above=unitColor(1.43-Math.abs(h+6-.1*x))*unitColor(3.55-x);
            const f=pixelOffset(beard,.52+X*.032,.39-h*.0308+female*.014);
            const l=beard.data[f+1]/255;
            const beardShape=style.beard===3?above:Math.max(line,above)*(style.beard===4?unitColor(3.9-x):1);
            const amount=unitColor((z+female*3.86-5)/3)*unitColor((h+13.5)*.54)*mouth*beardShape*
              (style.beard===1?.49:1)*unitColor(1.1-l);
            r+=(hair[0]*(.4+l)-r)*amount;
            g+=(hair[1]*(.4+l)-g)*amount;
            blue+=(hair[2]*(.4+l)-blue)*amount;
          }
          if(heat && !piece && y<.89) {
            const band=w*points[a+13]+u*points[b+13]+v*points[c+13];
            const side=w*points[a+15]+u*points[b+15]+v*points[c+15];
            const along=w*points[a+11]+u*points[b+11]+v*points[c+11];
            const relative=(r*.29+g*.57+blue*.14)/Math.max(.12,.29*skin[0]+.57*skin[1]+.14*skin[2]);
            const shade=dressed ? .61*light : Math.min(.93,Math.max(.13,.684*(1+1.28*(relative-1))*light));
            const neck=.857+(.814+.0035*x-.857)*unitColor((side+3)/7);
            const belt=style.kit===0 ? .562+.015*female+.005*unitColor(x/16) : .546;
            const shorts=y>.435 && y<belt && arm<.4 ? Math.max(unitColor((side+2)/1.2),unitColor((y-belt+.027)/.004)) : 0;
            const mask=unitColor((y-.061)/.008)*unitColor(.5+(neck-y)/.008)*unitColor((2.025-along)/.055)*(1-shorts);
            const rear=w*points[a+25]+u*points[b+25]+v*points[c+25];
            inkAt(heat,band,rear,side,ink);
            const R=ink[0],G=ink[1],B=ink[2],opacity=ink[3]*1.1*mask;
            const lum=.3*R+.59*G+.11*B,target=.84*shade+.16*lum;
            const limit=Math.min(1.05,target/Math.max(.001,lum-Math.min(R,G,B)),(1-target)/Math.max(.001,Math.max(R,G,B)-lum));
            r+=(target+(R-lum)*limit-r*light)*opacity/light;
            g+=(target+(G-lum)*limit-g*light)*opacity/light;
            blue+=(target+(B-lum)*limit-blue*light)*opacity/light;
          }
        } else if(piece<=4) {
          if(texture[pos+3]<89) continue;
          const fibers=Math.min(1.9,.25+.68*texture[pos+1]/(255*style.tone));
          let lit=piece===4?fibers*(1-bright)+.72*Math.sqrt(fibers)*bright:piece===2?.74:.32;
          if(piece<4) {alpha=.95*(1-likeness);if(alpha<.075) continue;}
          else {
            alpha=w*attributes[a+18]+u*attributes[b+18]+v*attributes[c+18];
            if(alpha<.16) continue;
            const grain=w*attributes[a+16]+u*attributes[b+16]+v*attributes[c+16];
            if(grain>0) {
              const seed=(Math.floor(tx*1236)*73856093)^(Math.floor(ty*1236)*19349663);
              lit+=(.76+.64*((seed>>>8)&255)/255-lit)*grain;
            }
          }
          r=hair[0]*lit;g=hair[1]*lit;blue=hair[2]*lit;
        } else if(piece===7) {
          const shoeTone=style.shoes===2?.23:1;
          r=texture[pos]/255*shoeTone;g=texture[pos+1]/255*shoeTone;blue=texture[pos+2]/255*shoeTone;
        } else if(piece===5 || style.sunglasses) {
          r=.074;g=.09;blue=.118;
        } else {
          r=.62;g=.85;blue=.98;alpha=.12;
        }
        depth[index]=d;
        data[out]=255*(r*light+spec)*alpha+data[out]*(1-alpha);
        data[out+1]=255*(g*light+spec)*alpha+data[out+1]*(1-alpha);
        data[out+2]=255*(blue*light+spec)*alpha+data[out+2]*(1-alpha);
        data[out+3]=255*alpha+data[out+3]*(1-alpha);
      }
    }
  }
}

let softwareSurface;
export function drawSoftwareAthlete(target,scene,view) {
  const ratio=Math.min(1,820/Math.max(target.width,target.height));
  if(!softwareSurface) softwareSurface=document.createElement('canvas');
  const canvas=softwareSurface;
  canvas.width=Math.round(target.width*ratio);
  canvas.height=Math.round(target.height*ratio);
  const ctx=canvas.getContext('2d');
  const frame=ctx.createImageData(canvas.width,canvas.height);
  const depth=new Float32Array(canvas.width*canvas.height).fill(-Infinity);
  const style=studioPalette(scene,view);
  for(const piece of scene.parts) rasterPiece(piece,scene,view,frame,depth,style);
  ctx.putImageData(frame,0,0);
  const out=target.getContext('2d');
  out.clearRect(0,0,target.width,target.height);
  out.drawImage(canvas,0,0,target.width,target.height);
}
