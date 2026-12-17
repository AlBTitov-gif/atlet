// The pre-editor male illustrations are 480 × 800. Coordinates here are in
// those plates, including the original stance, hands, feet and clothing.
// Adjacent views are never blended. Muscle colours follow the same pixels.
import { bodyComposition,figureMeasurements } from '../character.js';

const plateW=480, plateH=800;
const baseMale=figureMeasurements({source:'free',model:'m',build:'fit'});
const clampPlate=(x,a,b)=>Math.max(a,Math.min(x,b));
function easePlate(a,b,x) {
  if(a===b) return x>=b?1:0;
  const t=clampPlate((x-a)/(b-a),0,1);
  return t*t*(3-2*t);
}
function rowValue(y,knots,col=1) {
  if(y<=knots[0][0]) return knots[0][col];
  for(let i=1;i<knots.length;i++) {
    const a=knots[i-1],b=knots[i];
    if(y<=b[0]) return a[col]+(b[col]-a[col])*(y-a[0])/(b[0]-a[0]);
  }
  return knots[knots.length-1][col];
}

// Centre lines on the original plates. Arms use separate pivots, so changing
// a biceps measurement cannot expand a palm or elongate its fingers.
const plateGuides=[
  {neck:238,body:237,hip:237,
   seam:[[174,175,300],[231,159,315],[248,159,315],[291,153,321],[348,130,344],[440,118,355]],
   arm:[[160,156,318],[205,150,324],[245,129,344],[280,109,365],[320,91,380],[355,68,404],[390,52,422],[435,36,438]],
   leg:[[394,196,277],[446,192,282],[518,186,288],[558,175,297],[594,171,299],[690,165,305]]},
  {neck:254,body:246,hip:244,
   seam:[[174,199,296],[228,195,302],[246,193,311],[272,187,317],[300,179,318],[347,160,340],[440,138,348]],
   arm:[[160,186,321],[205,177,325],[240,172,337],[275,155,354],[305,142,362],[350,112,382],[385,91,398],[435,73,404]],
   leg:[[395,209,279],[446,209,280],[512,208,289],[560,204,304],[596,204,308],[691,195,307]]},
  {neck:247,body:247,hip:246,
   // Visible near arm occludes the trunk in profile. The front and the
   // back of the torso can change depth separately from that arm.
   profile:[[157,226,285,214,297],[204,237,301,194,302],[227,240,296,195,297],
     [253,250,287,197,288],[284,244,284,199,285],[300,242,282,198,282],
     [319,242,275,200,284],[334,239,269,201,291],[356,233,260,201,301],
     [371,228,257,200,304],[395,222,253,202,296],[413,218,248,203,288],
     [433,214,244,202,288],[455,214,244,205,288]],
   leg:[[403,245],[451,246],[524,247],[590,265],[690,262]]},
  {neck:241,body:242,hip:241,
   seam:[[174,199,298],[225,195,305],[248,183,312],[273,180,316],[300,172,323],[348,148,340],[442,126,356]],
   arm:[[160,182,317],[205,181,327],[249,159,343],[280,141,359],[325,118,381],[355,94,399],[391,73,416],[435,56,428]],
   leg:[[393,207,277],[448,207,282],[516,203,293],[556,202,304],[595,202,310],[690,196,314]]},
  {neck:240,body:240,hip:240,
   seam:[[175,178,302],[231,161,319],[248,161,319],[291,154,326],[348,131,349],[440,118,362]],
   arm:[[160,157,323],[205,152,328],[247,130,350],[280,109,371],[320,90,390],[355,67,413],[390,50,430],[435,36,444]],
   leg:[[395,199,281],[446,194,286],[520,187,293],[555,176,304],[595,174,306],[690,168,312]]},
];

export function originalProportions(sizes) {
  const ratios={};
  const height=sizes.height>0?sizes.height:baseMale.height;
  for(const key of Object.keys(baseMale)) {
    const actual=sizes[key] || baseMale[key];
    ratios[key]=actual*baseMale.height/(baseMale[key]*height);
  }
  const bounded=(key,min,max)=>clampPlate(ratios[key],min,max);
  return {
    neck:bounded('neck',.72,1.35), shoulders:bounded('shoulders',.71,1.27),
    chest:bounded('chest',.69,1.42), waist:bounded('waist',.72,1.82),
    belly:bounded('belly',.73,1.91), hips:bounded('hips',.78,1.51),
    biceps:bounded('biceps',.52,1.52), forearm:bounded('forearm',.56,1.49),
    wrist:bounded('wrist',.68,1.4), armLength:bounded('armLength',.86,1.16),
    thigh:bounded('thigh',.61,1.49), calf:bounded('calf',.61,1.48),
    ankle:bounded('ankle',.72,1.43), inseam:bounded('inseam',.88,1.115)
  };
}

function plateOutline(r,guide,index) {
  const side=index===2,diagonal=index%2===1;
  const depth=side?1:diagonal?.46:0;
  const rise=364*(r.inseam-1);
  const reach=154*(r.armLength-1);
  const waist=1+(r.waist-1)*(.89+.25*depth);
  const belly=1+(r.belly-1)*(.87+.36*depth);
  const hips=1+(r.hips-1)*(.95+.10*depth);
  const shoulder=1+(r.shoulders-1)*(1-.47*depth);
  const upper=1+(r.biceps-1)*(r.biceps<1?.66:.84);
  const wrist=1+(r.wrist-1)*.76;
  const palm=clampPlate(.46+.25*r.wrist+.29*r.shoulders,.86,1.08);
  // The jaw ends at y=109 in profile and y=113 in the rear oblique
  // view. Only widen the neck below this line, never the face or hair.
  const neck=1+(r.neck-1)*(side?.76:1);
  const girths=[[114,1],[118,1+(neck-1)*.2],[127,neck],
    [135,.72*neck+.28*shoulder],[158,shoulder],
    [180,shoulder],[213,r.chest],[236,r.chest*.84+.16*waist],
    [269,waist],[299,belly],[317,belly*.88+hips*.12],[344,belly*.52+hips*.48],
    [374,hips],[397,hips]];
  const armWidths=[[165,shoulder],[194,.56*upper+.44*shoulder],[225,upper],
    [247,upper],[261,.17+.39*upper+.44*r.forearm],[281,r.forearm],
    [300,r.forearm],[331,.45*r.forearm+.55*wrist],[352,wrist],[371,palm],[434,palm]];
  const calf=Math.min(r.calf,1+(r.calf-1)*.68);
  const thigh=Math.min(r.thigh,1+(r.thigh-1)*.87);
  const knee=.28+.37*calf+.35*thigh;
  const legs=[[387,hips],[425,thigh],[458,thigh],[486,thigh*.66+.34*knee],
    [519,knee],[546,knee],[577,calf],[601,calf],[648,calf*.6+.4*r.ankle],
    [690,r.ankle],[706,r.ankle],[730,1]];
  const torsoY=[[0,0],[130,130],[396-rise,396],[710,710],[800,800]];
  const armY=[[0,0],[165,165],[353+reach,353],[800+reach,800]];
  const hipShift=depth*(belly-1)*(index===3?13:-12);
  const offset=(y)=>hipShift*easePlate(191,306,y)*easePlate(410,329,y);
  // Give wide torsos enough clearance up to the elbow, then let the hand
  // follow the limb as a unit. Retain the framing of all eight directions.
  const spread=(shoulder-1)*(diagonal?74:96);
  const clearance=(Math.max(belly,waist)-1)*39+(r.forearm-1)*14-11;
  const extra=Math.max(0,clearance-spread);
  function armShift(y,sign) {
    const drift=spread+extra*easePlate(158,248,y)+reach*(diagonal?.36:.52)*easePlate(172,360,y);
    const safe=diagonal?19:3;
    return sign*(drift-Math.max(0,drift-safe)*easePlate(198,371,y));
  }
  function slice(y) {
    const sy=rowValue(y,torsoY),ay=rowValue(y,armY);
    const center=guide.neck+(guide.body-guide.neck)*easePlate(126,185,sy)
      +(guide.hip-guide.body)*easePlate(315,390,sy);
    const scale=rowValue(sy,girths),move=offset(sy);
    const legWidth=rowValue(sy,legs);
    const pelvis=easePlate(376,452,sy);
    const width=scale+(legWidth-scale)*pelvis;
    const body=x=>center+(x-center-move)/width;
    const leg=x=>{
      if(!pelvis) return body(x);
      const column=side || x<guide.hip?1:2;
      const axis=rowValue(sy,guide.leg,column);
      const travel=(hips-1)*.59+(r.thigh-1)*.41;
      const stance=side?0:travel*(travel>0?.53:.86)*(.29+.71*easePlate(724,432,sy));
      const delta=(axis-guide.hip)*stance;
      const anchor=center+move+(axis-center)*width;
      const dst=anchor+pelvis*(axis+delta-anchor);
      if(side) return axis+(x-dst)/width;
      const along=easePlate(0,Math.abs(dst-guide.hip)*.60,Math.abs(x-guide.hip));
      const root=guide.hip+(x-guide.hip)/width;
      const far=axis+(x-dst)/width;
      return root+along*(far-root);
    };
    const armScale=rowValue(ay,armWidths);
    if(side) {
      const row=guide.profile;
      const start=rowValue(ay,row),end=rowValue(ay,row,2);
      const mid=(start+end)*.5;
      const front=rowValue(sy,row,3),back=rowValue(sy,row,4);
      const round=easePlate(198,299,sy)*easePlate(425,301,sy);
      const chestDepth=(r.chest-1)*easePlate(122,190,sy)*easePlate(308,222,sy);
      const rump=(hips-1)*easePlate(280,373,sy)*easePlate(476,405,sy);
      const delta=-41*chestDepth-round*(r.belly-1)*41-23*rump;
      const behind=16*chestDepth+15*round*(r.waist-1)+29*rump;
      // In profile the palm lies over the shorts. Sample the arm on
      // its own length axis, then re-cover the occluded strip on the body.
      const shift=.16*delta+.21*behind;
      const armLeft=mid+shift-(mid-start)*armScale;
      // The arm and the waistband may be separated by over 50 source
      // rows. Hand off to independent sampling before either one reaches
      // the shorts. Interpolating their y-coordinates through the hem
      // would otherwise put a band of fabric across a foreshortened arm.
      const lower=easePlate(201,250,Math.min(ay,sy));
      const mask=easePlate(145,207,sy)*easePlate(465,365,sy);
      const origin=front+delta;
      const rear=back+behind;
      const trunkWidth=Math.max(.56,(rear-origin)/(back-front));
      const shoulderWidth=Math.max(.55,1+(armLeft-start-delta)/Math.max(14,start-front));
      const weight=easePlate(187,221,ay);
      const factor=palm+(armScale-palm)*easePlate(364,342,ay);
      return (x,p)=>{
        const base=leg(x);
        const u=(x-mid-shift)/factor+mid;
        const bodyPoint=front+(x-origin)/trunkWidth;
        const near=front+(x-origin)/shoulderWidth;
        const rowPoint=near+(bodyPoint-near)*lower;
        const armX=mid+(x-mid-shift)/armScale;
        const inner=easePlate(armLeft-6,armLeft+4,x);
        const joined=rowPoint+(armX-rowPoint)*inner*(1-lower);
        p[0]=base+mask*(joined-base);
        p[1]=sy+(ay-sy)*weight*inner*(1-lower);
        p[2]=u;p[3]=ay;
        p[4]=easePlate(190,219,ay)*easePlate(172,205,sy);
      };
    }
    const joint=easePlate(168,233,sy);
    // A short arm can finish before the torso row passes the fingertips.
    // Keep sampling the arm at its own height until BOTH layers are clear,
    // otherwise switching back to the leg mapping draws a second hand.
    const span=joint*easePlate(457,439,Math.min(ay,sy));
    const arms=[-1,1].map((sign,i)=>{
      const axis=rowValue(ay,guide.arm,i+1);
      const next=axis+armShift(ay,sign);
      const outer=rowValue(ay,guide.seam,i+1);
      const inner=rowValue(sy,guide.seam,i+1);
      const wish=center+(inner-center)*width+move;
      const proposed=next+(outer-axis)*armScale;
      const armSpan=Math.abs(outer-axis);
      const gap=easePlate(235,330,ay);
      const radius=armSpan*armScale;
      const min=Math.max(2,radius*(.77-.35*gap));
      const boundary=sign*Math.min(sign*(.5*proposed+.5*wish),sign*next-min);
      const previous=sign*(boundary-(center+move));
      const hip=sign*(inner-center)/Math.max(1,previous);
      const sleeve=armSpan/Math.max(1,sign*(next-boundary));
      return {axis,next,inner,outer,boundary,hip,sleeve};
    });
    return (x,p)=>{
      const sign=x<center+move?-1:1;
      const {axis,next,inner,outer,boundary,hip,sleeve}=arms[sign<0?0:1];
      const d=sign*(x-boundary);
      const sx=leg(x);
      const inArm=d>=0;
      const arm=axis+(x-next)/armScale;
      const middle=inner+(x-boundary)*hip;
      const torso=middle+(sx-middle)*easePlate(0,Math.min(26,Math.abs(boundary-center-move)*.82),-d);
      const joined=outer+(x-boundary)*sleeve;
      const limb=joined+(arm-joined)*easePlate(0,Math.max(2,Math.abs(next-boundary)*.76),d);
      p[0]=sx+span*((inArm?limb:torso)-sx);
      p[1]=sy+(ay-sy)*span*easePlate(-6,6,d);
    };
  }
  return slice;
}

// Recover the low-frequency light on the skin without bleeding the
// background, hair, shorts or muscle colours into the body. The relief of
// the source athlete is strongest on the athletic build, lighter elsewhere.
const plateLights=new WeakMap();
function plateIllumination(image) {
  if(plateLights.has(image)) return plateLights.get(image);
  const stride=plateW+1,n=(plateH+1)*stride;
  const sum=new Float64Array(n),area=new Uint32Array(n);
  for(let y=1;y<=plateH;y++) {
    let v=0,count=0;
    for(let x=1;x<=plateW;x++) {
      const i=((y-1)*plateW+x-1)*4;
      if(image[i]>58 && image[i]-image[i+2]>15) {
        v+=image[i+1];count++;
      }
      const j=y*stride+x;
      sum[j]=v+sum[j-stride];area[j]=count+area[j-stride];
    }
  }
  const shade=new Float32Array(plateW*plateH);
  for(let y=110;y<708;y++) for(let x=0;x<plateW;x++) {
    const k=y*plateW+x,i=k*4;
    if(image[i]<60 || image[i]-image[i+2]<16) continue;
    const r=y<350?27:16;
    const l=Math.max(0,x-r),h=Math.min(plateW,x+1+r);
    const a=(y-r)*stride+l,b=(y-r)*stride+h,c=(y+1+r)*stride+l,d=(y+1+r)*stride+h;
    const light=(sum[d]+sum[a]-sum[b]-sum[c])/(area[d]+area[a]-area[b]-area[c]);
    shade[k]=light-image[i+1];
  }
  plateLights.set(image,shade);
  return shade;
}

function softenPlate(image,frame,definition,belly) {
  const index=Math.min(frame,8-frame), g=plateGuides[index];
  const shade=plateIllumination(image),out=new Uint8ClampedArray(image);
  const smoothness=1-definition;
  for(let y=110;y<708;y++) {
    const start=index===2?0:rowValue(y,g.seam,1),end=index===2?480:rowValue(y,g.seam,2);
    const trunk=easePlate(198,242,y)*easePlate(354,320,y);
    const chest=easePlate(122,175,y)*easePlate(249,202,y);
    const limbs=easePlate(157,203,y)*easePlate(364,335,y)+easePlate(422,455,y)*easePlate(704,650,y);
    const profile=index===2?rowValue(y,g.profile):0;
    const center=g.body+(index===1?-22:index===3?14:0);
    for(let x=0;x<plateW;x++) {
      const j=y*plateW+(frame>4?479-x:x),i=j*4;
      if(!shade[j] || x<1 || x>=plateW-1) continue;
      const torso=x>start && x<end && (!profile || x<profile);
      const bellyLight=torso?trunk:0;
      const weight=smoothness*Math.max(limbs*.49,torso?chest*.53:0,bellyLight*(index>=3?.67:.88));
      const shape=1-((x-center+7)/60)**2-((y-276)/60)**2;
      const soft=bellyLight*belly*clampPlate(shape*25-12,-30,14);

      const grain=(image[i+1]*4-image[i-3]-image[i+5]-image[i+1-4*plateW]-image[i+1+4*plateW]);
      let delta=weight*shade[j]+soft+weight*clampPlate(grain*.21,-3.3,3.3);
      if(index===0 || index===1) {
        const navel=((x-center)/6)**2+((y-293)/5)**2;
        delta*=easePlate(.04,1.4,navel);
      }
      out[i]+=delta*.92;out[i+1]+=delta;out[i+2]+=delta*.98;
    }
  }
  return out;
}

// The source has the highest definition. Anchor the automatic scale there
// so that moving a single slider by 0.1 does not change the entire surface.
const peakPlate=bodyComposition({model:'m'},baseMale).definition;
export function originalDefinition(settings,sizes) {
  if(settings.definition!=null) return settings.definition;
  return Math.min(100,Math.round(bodyComposition(settings,sizes).definition*100/peakPlate));
}

export function originalSurface(image,sizes,frame,settings={model:'m'}) {
  const r=originalProportions(sizes);
  const definition=originalDefinition(settings,sizes);
  if(definition===100 && r.belly<=1) return image;
  return softenPlate(image,frame,definition/100,easePlate(1,1.55,r.belly));
}

// Profile only. Separate the near wrist and hand from the shorts BEFORE
// either layer moves. The outline is in source coordinates, including the
// gap under the thumb and the fingertips extending past the hem.
const palmOutline=[
  [190,238,300],[203,239,300],[222,239,296],[238,240,292],[245,241,289],
  [250,244,287],[255,250,286],[260,253,285],[270,249,285],[280,245,284],
  [290,243,283],[300,242,281],[310,242,279],[318,242,276],[328,241,271],[336,240,268],
  [346,238,263],[354,236,261],[358,232,261],[360,225,261],[366,220,257],
  [370,216,257],[374,216,256],[378,212,255],[382,209,255],[386,208,254],
  [388,209,254],[389,224,254],[400,221,252],[412,218,250],[422,216,247],
  [426,216,246],[428,224,245],[439,223,236]
];
const palmTips=[[215,425],[219,427],[222,423],[225,435],[229,438],
  [231,432],[233,436],[236,436],[239,428],[242,431],[245,424],[248,421]];
export function profileArmCoverage(x,y) {
  if(y<190 || y>439 || x<204 || x>302) return 0;
  const inset=easePlate(300,320,y)*easePlate(372,355,y);
  const left=rowValue(y,palmOutline)+inset,right=rowValue(y,palmOutline,2)-easePlate(324,300,y)-1.25*inset;
  let alpha=easePlate(left-1.6,left+.9,x)*easePlate(right+1.5,right-.9,x);
  if(y>379 && y<389) {
    const edge=rowValue(y,[[379,224],[382,219],[386,216],[389,212]]);
    alpha*=1-easePlate(edge-1,edge+1,x)*easePlate(225,223,x);
  }
  if(y>420) alpha*=easePlate(-1.1,1.1,rowValue(x,palmTips)-y);
  return alpha;
}

function profileFabric(image,read) {
  const fabric=new Uint8ClampedArray(image);
  for(let y=281;y<=446;y++) {
    const left=rowValue(y,palmOutline),right=rowValue(y,palmOutline,2);
    // Reconstruct the narrow hidden strip using fabric from the same row.
    // Sample beyond the shadow. Carry the slope of the waist and hem.
    const l=Math.max(205,Math.floor(left)-7);
    const r=Math.min(Math.ceil(right)+7,Math.floor(rowValue(y,plateGuides[2].profile,4))-5);
    for(let x=l;x<=r+2;x++) {
      const shadow=easePlate(349,369,y)*easePlate(403,390,y);
      const t=easePlate(l,r,x);
      const fabricWeight=t+(1-t)*shadow*easePlate(204,218,x);
      const end=easePlate(446,438,y);
      const blend=easePlate(281,314,y)*end*easePlate(l,l+4,x)*easePlate(r+2,r-2,x);
      const high=easePlate(340,313,y);
      const low=easePlate(396,420,y);
      const a=read(l,Math.round(y+(x-l)*(.18*high+.04*low)));
      const b=read(r,Math.round(y-(r-x)*(.18*high+.04*low)));
      const volume=shadow*easePlate(204,219,x)*(1-t);
      const texture=read(264+Math.floor((x-204)*.35),y);
      const k=read(x,y);
      for(let j=0;j<3;j++) {
        const fill=image[a+j]+(image[b+j]-image[a+j])*fabricWeight-
          volume*(3+.42*(image[b+j]-image[texture+j]));
        fabric[k+j]+=(fill-image[k+j])*blend;
      }
    }
  }
  // Rebuild the surface behind the forearm up to the elbow. The side
  // illustration has no visible lower back in this region. Use nearby
  // torso and waistband samples, never the arm that covers them.
  for(let y=218;y<=345;y++) {
    const left=Math.floor(rowValue(y,palmOutline))-6;
    const right=Math.floor(rowValue(y,plateGuides[2].profile,4));
    const start=easePlate(218,249,y)*easePlate(345,331,y);
    const skin=read(Math.min(230,left-1),Math.min(318,y));
    for(let x=left;x<right;x++) {
      const amount=start*easePlate(left,left+6,x)*easePlate(right,right-3,x);
      const t=clampPlate((x-left)/(right-left),0,1);
      const depth=.99+.08*Math.sin(t*Math.PI)-.14*t;
      const hem=y-(321-(x-235)*.213);
      const band=read(222,Math.round(325+clampPlate(hem,1,28)));
      const fabricWeight=easePlate(-1.4,1.7,hem);
      const k=read(x,y);
      for(let j=0;j<3;j++) {
        const torso=image[skin+j]*depth;
        const layer=torso+(image[band+j]*(.96+.1*t)-torso)*fabricWeight;
        fabric[k+j]+=(layer-fabric[k+j])*amount;
      }
    }
  }
  return fabric;
}

// The original profile includes shallow notches between the abs. When
// the abdomen becomes round, follow a smoothed outline there only. Offset
// samples a few pixels either way, leaving the texture and the arm alone.
function abdomenEdge(image,read,round) {
  const edge=new Float32Array(plateH),diff=new Float32Array(plateH);
  if(!round) return diff;
  const light=k=>image[k]*.3+image[k+1]*.6+image[k+2]*.1;
  for(let y=204;y<=355;y++) {
    let x=180;
    while(x<220 && light(read(x,y))<66) x++;
    const a=light(read(x-1,y)),b=light(read(x,y));
    edge[y]=x-1+(66-a)/Math.max(1,b-a);
  }
  for(let y=217;y<=342;y++) {
    let soft=0;
    for(let k=-12;k<=12;k++) soft+=edge[y+k]*(13-Math.abs(k))/169;
    diff[y]=(edge[y]-soft)*round*easePlate(217,242,y)*easePlate(342,313,y);
  }
  return diff;
}

export function originalPixels(image,sizes,frame) {
  const r=originalProportions(sizes);
  if(Object.values(r).every(value=>Math.abs(value-1)<1e-8)) return image;
  const mirrored=frame>4,index=mirrored?8-frame:frame;
  const guide=plateGuides[index];
  const slice=plateOutline(r,guide,index);
  const out=new Uint8ClampedArray(image.length),p=[0,0,0,0,0];
  out.set(image.subarray(0,115*plateW*4));
  const read=(x,y)=>(y*plateW+(mirrored?plateW-1-x:x))*4;
  const layer=index===2?profileFabric(image,read):image;
  const edge=index===2?abdomenEdge(image,read,easePlate(1,1.4,r.belly)):null;
  for(let y=115;y<plateH;y++) {
    const map=slice(y);
    for(let x=0;x<plateW;x++) {
      map(x,p);
      if(edge && p[1]>217 && p[1]<342 && p[0]<222) {
        const k=Math.floor(p[1]);
        p[0]+=(edge[k]+(edge[k+1]-edge[k])*(p[1]-k))*easePlate(222,204,p[0]);
      }
      const dx=clampPlate(p[0],0,plateW-1.0001),dy=clampPlate(p[1],0,plateH-1.0001);
      const x0=Math.floor(dx),y0=Math.floor(dy);
      const i=read(x0,y0),j=i+(mirrored?-4:4),dest=read(x,y);
      const fx=dx-x0,fy=dy-y0;
      for(let k=0;k<3;k++) {
        const a=layer[i+k]+(layer[j+k]-layer[i+k])*fx;
        const b=layer[i+k+plateW*4]+(layer[j+k+plateW*4]-layer[i+k+plateW*4])*fx;
        out[dest+k]=a+(b-a)*fy;
      }
      if(index===2 && (p[4] || dy>281) && dy<525 && x>148 && x<342) {
        const a=p[4]*profileArmCoverage(p[2],p[3]);
        const xx=Math.floor(p[2]),yy=Math.floor(p[3]);
        const ix=read(xx,yy),jx=ix+(mirrored?-4:4);
        const u=p[2]-xx,v=p[3]-yy;
        const mix=easePlate(0,3.5,Math.hypot(dx-p[2],dy-p[3]));
        for(let k=0;k<3;k++) {
          const above=image[ix+k]+(image[jx+k]-image[ix+k])*u;
          const below=image[ix+k+plateW*4]+(image[jx+k+plateW*4]-image[ix+k+plateW*4])*u;
          const hand=above+(below-above)*v;
          const front=image[i+k]+(image[j+k]-image[i+k])*fx;
          const back=image[i+k+plateW*4]+(image[j+k+plateW*4]-image[i+k+plateW*4])*fx;
          const src=front+(back-front)*fy;
          const bg=out[dest+k];
          out[dest+k]=src+(bg+(hand-bg)*a-src)*mix;
        }
      }
      out[dest+3]=255;
    }
  }
  return out;
}
