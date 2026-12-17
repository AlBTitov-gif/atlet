import { strandControls } from '../character.js';

// Variants use the same strand texture and attachment roots. Deform the
// tips in the head's frame, independent of height and screen orientation.
export function hairAsset(style) {
  return {crew:'buzz',fade:'wave',temples:'buzz',coils:'curls',shoulder:'pixie'}[style]||style;
}

function hairStep(a,b,x) {
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
}

export function fitStrands(c,transform,positions,channels) {
  const {headScale,joints,height,base}=transform;
  const eyeY=height+(joints.eye[1]-base)*headScale;
  const eyeZ=joints.eye[2]*height/base;
  const style=c.hair, can=strandControls(style);
  const mirror=can.mirror && c.mirrorHair?-1:1;
  // Short cuts follow the skull closely. Their original surface is the
  // minimum volume. Scaling them below that would punch holes in the crown.
  const volume=can.volume?Math.pow(c.hairVolume/100,2.4):0;
  const opening=c.hairReveal/100;
  const length=1+(c.hairLength-50)*.009;
  const density=Math.max(0,transform.composition.faceVolume);
  for(let i=0;i<positions.length;i+=3) {
    let x=positions[i]/headScale, y=(positions[i+1]-eyeY)/headScale, z=(positions[i+2]-eyeZ)/headScale;
    const front=hairStep(-3.7,2,z);
    if(can.reveal) {
      // Sweep the fringe along an arc round the temple. It is attached at
      // the part and can be brought back over the eye with the slider.
      const side=hairStep(5,1,x);
      const bob=style==='bob', short=style==='crop'||style==='braid';
      const low=hairStep(7.8,-.8,y);
      const bend=opening*front*low*side;
      const angle=(short?.14:bob?.914:.79)*bend;
      const cs=Math.cos(angle),sn=Math.sin(angle);
      const dx=x*cs-(z+5.4)*sn;
      z=(z+5.4)*cs+x*sn-5.4;
      x=dx;
      const lift=short?3.65:bob?3.12:2.65;
      const rise=lift*bend*hairStep(-11,-2,y);
      y+=rise;
      z-=rise*.28;
    }
    if(can.length && y<0) {
      const shoulder=style==='shoulder';
      const scale=shoulder?1.81*length:length;
      // Leave the roots intact and keep the order of vertices along
      // the strand even at the shortest setting.
      y+=(scale-1)*Math.min(0,y+1);
      if(shoulder) {
        const flare=hairStep(-3,-19,y);
        x*=1+flare*(.36+density*.09);
        z-=flare*.56+hairStep(-14,-19,y)*hairStep(-4,-12,z)*4.5;
      }
      // Keep longer locks outside the shoulder and back of a wider torso.
      if(style==='long'||style==='braid'||style==='bun') {
        const back=hairStep(-8,-23,y);
        z-=back*(.72+4.4*density);
        x*=1+back*density*.12;
      }
    }
    if(style==='coils') {
      x*=.962;
      z=(z+7)*.962-7;
      y-=.9*hairStep(-2,10,y);
    }
    const crown=hairStep(.1,9,y);
    const spread=hairStep(3,8,Math.abs(x));
    x*=1+volume*spread*.13;
    y+=volume*crown*1.78;
    z+=volume*hairStep(.8,5.8,Math.abs(z+7))*Math.sign(z+7)*.69;

    // The last channel is coverage for the trimmed sides, and the first
    // identifies close-cropped fibres for both the GPU and software paths.
    let coverage=1,grain=0;
    const back=hairStep(-4,-14,z);
    const line=y+3.9*back;
    if(style==='crew') {
      grain=1;
      coverage=.065+.935*hairStep(.1,5.2,line);
    } else if(style==='fade'||style==='coils') {
      const t=hairStep(style==='fade'?1.15:-1,style==='fade'?6.7:4.5,line);
      coverage=.045+.955*t;
      grain=1-t;
    } else if(style==='temples') {
      const peak=hairStep(-9,-3,z)*hairStep(2,5.8,Math.abs(x));
      const top=hairStep(2.1,8,y);
      coverage=(.55+.45*hairStep(-4.,1.,line))*(1-hairStep(-8.2,-1.1,z+peak*2.35+top*3.55)*hairStep(0,4.6,y));
      grain=1-coverage;
    }
    positions[i]=x*mirror*headScale;
    positions[i+1]=eyeY+y*headScale;
    positions[i+2]=eyeZ+z*headScale;
    channels[i]=grain;
    channels[i+2]=coverage;
  }
}
