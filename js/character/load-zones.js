import { MUSCLES } from '../muscles.js';

// Define the training regions in the unscaled anatomical pose. A vertex keeps
// its group as the user changes body proportions or rotates the camera.
// No muscle colours or workout values are stored on disk.
const loadIndex=Object.fromEntries(MUSCLES.map((name,i)=>[name,i]));
const saturation=v=>Math.min(1,Math.max(0,v));
function taper(a,b,v) {
  const x=saturation((v-a)/(b-a));
  return x*x*(3-2*x);
}

export function muscleZones(surface,local,transform) {
  const {joints,base}=transform;
  const {shoulder,elbow,wrist,size}=joints;
  const result=new Float32Array(local.length/2);
  const female=base===166;
  for(let i=0;i<local.length;i+=4) {
    const x=Math.abs(local[i]),y=local[i+1],z=local[i+2],along=local[i+3];
    if(y<.08 || y>.863) continue;
    const arm=surface.parts[i]/255;
    const shoulderX=x/shoulder[0];
    const mid=along<1?shoulder[2]+(elbow[2]-shoulder[2])*along:elbow[2]+(wrist[2]-elbow[2])*(along-1);
    let id,weight=0;
    const deltoid=taper(.76,.822,y)*taper(.62,1.05,shoulderX);
    if(arm>.34 || deltoid>.04) {
      const out=taper(.77,1.31,shoulderX);
      const cap=.105+out*.30;
      const front=(z-mid)/4;
      if(along<cap) {
        id='shoulders';
        weight=Math.max(deltoid,taper(.26,.64,arm))*taper(cap+.017,cap-.083,along);
      } else if(along<.965) {
        id=front>0?'biceps':'triceps';
        const start=Math.max(cap,.19-.09*Math.abs(front));
        weight=taper(start-.022,start+.09,along)*taper(.965,.84,along)*taper(.02,.43,Math.abs(front));
      } else {
        id='forearms';
        weight=taper(.96,1.09,along)*taper(1.93,1.54,along);
      }
    } else if(y>.552) {
      const front=z-(size.waist[3]+(size.chest[3]-size.waist[3])*taper(.62,.75,y));
      const sep=taper(.55,4,Math.abs(front));
      if(front<0) {
        id='back';
        const upper=.864-Math.min(.063,.075*shoulderX);
        const lower=.565+.063*shoulderX;
        weight=taper(lower,lower+.041,y)*taper(upper,upper-.028,y)*sep*taper(.16,1.15,x);
      } else {
        const half=size.chest[0]*.165;
        const u=x/half;
        const chestBottom=(female?.70:.711)+.029*(u-.5)**2+.013*taper(.62,1,u);
        if(y>chestBottom) {
          id='chest';
          const upper=(female?.805:.812)-.069*(u-.45)**2;
          weight=taper(chestBottom,chestBottom+.014,y)*taper(upper,upper-.018,y)*
                 taper(1.06,.78,u)*taper(.15,1,x)*sep;
        } else {
          id='core';
          const width=size.waist[0]*(.161+.016*taper(.63,.705,y));
          const radius=x/width;
          const lower=(female?.572:.558)+.049*radius**1.6;
          weight=taper(lower,lower+.021,y)*taper(chestBottom,chestBottom-.012,y)*
                 taper(1.03,.86,radius)*sep;
        }
      }
    } else if(y>.293) {
      const front=z-(size.thigh[3]+(size.hips[3]-size.thigh[3])*taper(.385,.51,y));
      const u=(x-size.thigh[1])/(size.thigh[0]*.165);
      const glute=.425+.026*u*u+.012*u;
      if(front<0 && y>glute) {
        id='glutes';
        weight=taper(glute,glute+.019,y)*taper(.55-.013*u*u,.5-.006*u*u,y)*
          taper(-.3,-4.5,front)*taper(.12,1.57,x);
      } else {
        id=front>0?'quads':'hamstrings';
        const lower=(front>0?.302:.299)+.017*u*u;
        const top=front>0?.49+.045*u-.015*u*u:glute;
        weight=taper(lower,lower+.025,y)*taper(top,top-.036,y)*taper(.05,3.8,Math.abs(front));
      }
    } else {
      id='calves';
      const front=z-size.calf[3];
      const u=Math.abs(x-size.calf[1])/(size.calf[0]*.168);
      const lower=.10+.034*u;
      weight=taper(lower,lower+.061,y)*taper(.277-.014*u,.25-.02*u,y)*taper(7.4,1.45,front);
    }
    result[i/2]=loadIndex[id];
    result[i/2+1]=weight;
  }
  return result;
}
