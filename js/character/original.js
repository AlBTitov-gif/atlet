// The pre-editor male illustrations are 480 × 800. Coordinates here are in
// those plates, including the original stance, hands, feet and clothing.
// Adjacent views are never blended. Muscle colours follow the same pixels.
import { bodyComposition,figureMeasurements } from '../character.js';

const plateW=480, plateH=800;
const baseMale=figureMeasurements({source:'free',model:'m',build:'fit'});
const clampPlate=(x,a,b)=>Math.max(a,Math.min(x,b));
function easePlate(a,b,x) {
  if(a<b) {
    if(x<=a) return 0;
    if(x>=b) return 1;
  } else {
    if(a===b) return x>=b?1:0;
    if(x<=b) return 1;
    if(x>=a) return 0;
  }
  const t=(x-a)/(b-a);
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

// Interpolate the thickness along a limb without introducing a corner
// at the measured section or going beyond either measured diameter.
export function plateCurve(y,knots) {
  if(y<=knots[0][0]) return knots[0][1];
  for(let i=1;i<knots.length;i++) {
    const a=knots[i-1],b=knots[i];
    if(y>b[0]) continue;
    const length=b[0]-a[0],d=(b[1]-a[1])/length;
    if(!d) return a[1];
    const prev=knots[i-2],next=knots[i+1];
    const l=prev?(a[1]-prev[1])/(a[0]-prev[0]):0;
    const r=next?(next[1]-b[1])/(next[0]-b[0]):0;
    const left=d*l>0?2*l*d/(d+l):0;
    const right=d*r>0?2*r*d/(d+r):0;
    const t=(y-a[0])/length;
    return a[1]+t*t*(3-2*t)*(b[1]-a[1])+length*t*(1-t)*((1-t)*left-t*right);
  }
  return knots.at(-1)[1];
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

// Incompatible measurements can imply an abrupt step or even a fold
// between two adjacent sections of the drawing. Ease only the visual
// ratios outside their usual range. Never change a number in the diary.
function blendPlateSections(r) {
  function pair(a,b,min,max,share=.5) {
    const ratio=r[a]/r[b];
    if(ratio>=min && ratio<=max) return;
    const edge=ratio<min?min:max;
    const gap=ratio-edge;
    const target=edge+gap/(1+Math.abs(gap)/.052);
    const adjust=target/ratio;
    r[a]*=adjust**share;
    r[b]*=adjust**(share-1);
  }
  pair('shoulders','chest',.82,1.06,.53);
  pair('neck','shoulders',.84,1.18,.88);
  pair('waist','belly',.91,1.05);
  pair('waist','chest',.79,1.35,.72);
  pair('hips','belly',.765,1.20,.72);
  pair('waist','belly',.90,1.065);
  pair('biceps','shoulders',.74,1.26,.91);
  pair('forearm','biceps',.78,1.24,.74);
  pair('wrist','forearm',.77,1.23,.81);
  pair('thigh','hips',.74,1.19,.88);
  pair('calf','thigh',.76,1.23,.76);
  pair('ankle','calf',.78,1.23,.81);
  return r;
}

export function originalProportions(sizes) {
  const ratios={};
  const height=sizes.height>0?sizes.height:baseMale.height;
  for(const key of Object.keys(baseMale)) {
    const actual=sizes[key] || baseMale[key];
    ratios[key]=actual*baseMale.height/(baseMale[key]*height);
  }
  const bounded=(key,min,max)=>clampPlate(ratios[key],min,max);
  return blendPlateSections({
    neck:bounded('neck',.72,1.35), shoulders:bounded('shoulders',.71,1.27),
    chest:bounded('chest',.69,1.42), waist:bounded('waist',.72,1.82),
    belly:bounded('belly',.73,1.91), hips:bounded('hips',.78,1.51),
    biceps:bounded('biceps',.52,1.52), forearm:bounded('forearm',.56,1.49),
    wrist:bounded('wrist',.68,1.4), armLength:bounded('armLength',.86,1.16),
    thigh:bounded('thigh',.61,1.49), calf:bounded('calf',.61,1.48),
    ankle:bounded('ankle',.72,1.43), inseam:bounded('inseam',.88,1.115)
  });
}

function plateOutline(r,guide,index) {
  const side=index===2,diagonal=index%2===1;
  const depth=side?1:diagonal?.46:0;
  const rise=364*(r.inseam-1);
  const reach=154*(r.armLength-1);
  // At wider waists the arm separation compresses the visible torso.
  // Keep the larger estimates distinguishable, especially in profile.
  const roundness=easePlate(1.37,1.86,r.belly);
  const waist=1+(r.waist-1)*(.89+.25*depth+.13*roundness);
  const belly=1+(r.belly-1)*(.87+.36*depth+.093*roundness);
  const hips=1+(r.hips-1)*(.95+.10*depth);
  const leanTorso=1-easePlate(.68,.89,r.chest);
  const leanUpper=leanTorso*(1-easePlate(.58,.82,r.biceps));
  const shoulder=1+(r.shoulders-1)*(1-.47*depth)-(.074*leanTorso+.084*leanUpper)*depth;
  const leanChest=1-easePlate(.73,.95,r.chest);
  const leanHip=1-easePlate(.82,.97,r.hips);
  const leanArm=1-easePlate(.62,.85,r.biceps);
  const heavy=easePlate(1.12,1.68,r.belly);
  // A larger abdomen on a narrow torso has more forward depth. A broad
  // chest at the same waist size keeps its fuller upper silhouette.
  const forward=easePlate(1.16,1.34,r.belly/(.52*r.chest+.48*r.hips))*
    easePlate(1.09,.94,r.chest)*easePlate(1.04,1.24,r.belly);
  const upper=1+(r.biceps-1)*(r.biceps<1?.66+.09*leanArm+(.11*leanTorso+.165*leanUpper)*depth:
    .84+.19*easePlate(1.02,1.27,r.biceps));
  const wrist=1+(r.wrist-1)*.76;
  const palm=clampPlate(.46+.25*r.wrist+.29*r.shoulders,.86,1.08);
  // The jaw ends at y=109 in profile and y=113 in the rear oblique
  // view. Only widen the neck below this line, never the face or hair.
  const neck=1+(r.neck-1)*(side?.76:1);
  const girths=[[114,1],[118,1+(neck-1)*.2],[127,neck],
    [135,.72*neck+.28*shoulder],[158,shoulder],
    [180,shoulder],[213,r.chest-.047*leanTorso*depth],[236,r.chest*.84+.16*waist],
    [269,waist],[296,belly*.92+hips*.08],[322,belly*.68+hips*.32],
    [354,belly*.27+hips*.73],[390,hips]];
  // A narrow chest changes the depth of the deltoid cap earlier than
  // it changes the arm. Keep the elbow and reach tied to the arm itself.
  const cap=shoulder-.096*leanUpper*depth;
  const armWidths=[[165,cap],[194,.56*upper+.44*cap-.054*leanUpper*depth],[225,upper],
    [247,upper],[261,.17+.39*upper+.44*r.forearm],[281,r.forearm],
    [300,r.forearm],[331,.45*r.forearm+.55*wrist],[352,wrist],[371,palm],[434,palm]];
  const calf=Math.min(r.calf,1+(r.calf-1)*(.68+.14*easePlate(1.06,1.34,r.calf)));
  const thigh=Math.min(r.thigh,1+(r.thigh-1)*(.87+.09*easePlate(1.09,1.38,r.thigh)));
  // The joint changes less than the muscle around it. Smooth the outline of
  // the knee in large legs instead of pinching it between two bulges.
  const padding=easePlate(1.04,1.29,.51*thigh+.49*calf);
  const knee=.28+.37*calf+.35*thigh+.11*padding;
  const legs=[[350,hips],[452,thigh],[458,thigh],[486,thigh*.66+.34*knee],
    [519,knee],[546,knee+.02*padding],[577,calf-.025*padding],[601,calf],[648,calf*.6+.4*r.ankle],
    [690,r.ankle],[706,r.ankle],[730,1]];
  const torsoY=[[0,0],[130,130],[236-.22*rise,236],[396-rise,396],[710,710],[800,800]];
  const armY=[[0,0],[177,177],[353+reach,353],[800+reach,800]];
  const adjustment=.36*Math.abs(rise)+.26*Math.abs(reach);
  const hipShift=depth*(belly-1)*(index===3?13:-12);
  const offset=(y)=>hipShift*easePlate(191,301,y)*easePlate(449,301,y);
  // Give wide torsos enough clearance up to the elbow, then let the hand
  // follow the limb as a unit. Retain the framing of all eight directions.
  const spread=(shoulder-1)*(diagonal?74:96);
  const clearance=(Math.max(belly,waist)-1)*39+(r.forearm-1)*14-11;
  const extra=Math.max(0,clearance-spread);
  function armShift(y,sign) {
    const drift=spread+extra*easePlate(158,248,y)+reach*(diagonal?.36:.52)*easePlate(172,360,y);
    const safe=diagonal?19:3;
    const room=easePlate(1.36,1.81,Math.max(belly,waist))*easePlate(210,292,y)*easePlate(385,307,y);
    return sign*(drift-Math.max(0,drift-safe)*easePlate(198,371,y)+6*room);
  }
  function slice(y) {
    const sy=rowValue(y,torsoY),ay=rowValue(y,armY);
    const center=guide.neck+(guide.body-guide.neck)*easePlate(126,185,sy)
      +(guide.hip-guide.body)*easePlate(315,390,sy);
    const scale=plateCurve(sy,girths),move=offset(sy);
    const legWidth=plateCurve(sy,legs);
    const pelvis=easePlate(346,467,sy);
    const width=scale+(legWidth-scale)*pelvis;
    const body=x=>center+(x-center-move)/width;
    // The leg axes, hip displacement and stance are constant along a scanline.
    const travel=(hips-1)*.59+(r.thigh-1)*.41;
    const stance=side?0:travel*(travel>0?.53:.86)*(.29+.71*easePlate(724,432,sy));
    function legColumn(column) {
      const axis=rowValue(sy,guide.leg,column);
      const delta=(axis-guide.hip)*stance;
      const anchor=center+move+(axis-center)*width;
      const dst=anchor+pelvis*(axis+delta-anchor);
      if(side) return x=>axis+(x-dst)/width;
      const fade=Math.abs(dst-guide.hip)*.60;
      return x=>{
        const along=easePlate(0,fade,Math.abs(x-guide.hip));
        const root=guide.hip+(x-guide.hip)/width;
        const far=axis+(x-dst)/width;
        return root+along*(far-root);
      };
    }
    const left=pelvis?legColumn(1):body;
    const right=pelvis && !side?legColumn(2):left;
    const leg=x=>x<guide.hip?left(x):right(x);
    if(Math.min(sy,ay)>=465) return (x,p)=>{p[0]=leg(x);p[1]=sy;p[4]=0;};
    const armScale=plateCurve(ay,armWidths);
    const capLift=leanUpper*6*easePlate(140,184,sy)*easePlate(235,202,sy);
    if(side) {
      const row=guide.profile;
      const start=rowValue(ay,row),end=rowValue(ay,row,2);
      const mid=(start+end)*.5;
      const front=rowValue(sy,row,3),back=rowValue(sy,row,4);
      const round=easePlate(198,299,sy)*easePlate(425,301,sy);
      const chestDepth=(r.chest-1)*easePlate(122,190,sy)*easePlate(308,222,sy);
      const rump=(hips-1)*easePlate(280,373,sy)*easePlate(476,405,sy);
      const lowerBelly=heavy*easePlate(240,316,sy)*easePlate(448,335,sy);
      const delta=-(41+23*leanChest+13*leanTorso)*chestDepth-round*(r.belly-1)*(41+7*roundness)
        -(23+16*leanHip)*rump-(8+3*roundness)*lowerBelly
        -8*forward*easePlate(211,300,sy)*easePlate(405,311,sy);
      const behind=(16+12*leanChest+9*leanTorso)*chestDepth+15*round*(r.waist-1)+(29+22*leanHip)*rump;
      // In profile the palm lies over the shorts. Sample the arm on
      // its own length axis, then re-cover the occluded strip on the body.
      const shift=.16*delta+.21*behind-2.8*leanUpper*easePlate(131,171,sy)*easePlate(255,213,sy);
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
      const coverage=easePlate(190,219,ay)*easePlate(172,205,sy);
      const lift=(9*leanTorso+4*leanUpper)*easePlate(145,199,sy)*easePlate(249,211,sy);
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
        p[1]=sy+(ay-sy)*weight*inner*(1-lower)+lift*easePlate(233,203,p[0])+capLift*easePlate(218,243,p[0]);
        p[2]=u;p[3]=ay;
        p[4]=coverage;
      };
    }
    const joint=easePlate(168,233,sy);
    const seamWidth=26-12*easePlate(241,342,sy);
    const riseChest=index<=1?(8*leanChest+4*leanTorso+2*leanUpper)*easePlate(145,197,sy)*easePlate(260,215,sy):0;
    // A short arm can finish before the torso row passes the fingertips.
    // Keep sampling the arm at its own height until BOTH layers are clear,
    // otherwise switching back to the leg mapping draws a second hand.
    const span=joint*easePlate(457,439,Math.min(ay,sy));
    // A lean deltoid starts lifting above the arm separation. Skipping
    // these rows leaves a horizontal step on both rear shoulders.
    if(!span && !riseChest && !capLift) return (x,p)=>{p[0]=leg(x);p[1]=sy;};
    // Move both coordinates across the attachment together. The distance
    // between corresponding rows grows with reach and inseam.
    const connect=easePlate(386,258,Math.min(sy,ay));
    const seam=6+connect*adjustment;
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
      const toBody=Math.min(seamWidth,Math.abs(boundary-center-move)*.82);
      // Preserve the inner edge of a full forearm. When a broad waist
      // narrows the gap, compress the empty strip before the limb itself.
      const close=easePlate(226,298,ay)*easePlate(386,337,ay)*
        easePlate(1.22,2.1,armScale*sleeve);
      const toArm=Math.max(3,Math.abs(next-boundary)*(.76-.56*close));
      return {axis,next,inner,outer,boundary,hip,sleeve,toBody,toArm};
    });
    return (x,p)=>{
      const sign=x<center+move?-1:1;
      const {axis,next,inner,outer,boundary,hip,sleeve,toBody,toArm}=arms[sign<0?0:1];
      const d=sign*(x-boundary);
      const sx=leg(x);
      let point;
      if(d>=0) {
        const arm=axis+(x-next)/armScale;
        const joined=outer+(x-boundary)*sleeve;
        point=joined+(arm-joined)*easePlate(0,toArm,d);
      } else {
        const middle=inner+(x-boundary)*hip;
        point=middle+(sx-middle)*easePlate(0,toBody,-d);
      }
      const blend=easePlate(-seam,seam,d);
      point+=connect*(outer-inner)*(d<0?blend:blend-1);
      p[0]=sx+span*(point-sx);
      const lift=riseChest+(capLift-riseChest)*easePlate(-28,11,d);
      p[1]=sy+(ay-sy)*span*blend+lift;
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
  // Mix several windows for the torso. A single rectangular average can
  // leave the outlines of the abdominal muscles embossed on a soft build.
  function localLight(x,y,r,fallback) {
    const l=Math.max(0,x-r),h=Math.min(plateW,x+1+r);
    const a=(y-r)*stride+l,b=(y-r)*stride+h,c=(y+1+r)*stride+l,d=(y+1+r)*stride+h;
    const count=area[d]+area[a]-area[b]-area[c];
    return count?(sum[d]+sum[a]-sum[b]-sum[c])/count:fallback;
  }
  const shade=new Float32Array(plateW*plateH);
  for(let y=110;y<708;y++) for(let x=0;x<plateW;x++) {
    const k=y*plateW+x,i=k*4;
    if(image[i]<33 || image[i]-image[i+2]<7) continue;
    const r=y<350?27:16;
    const green=image[i+1];
    let light=localLight(x,y,r,green);
    const belly=easePlate(195,229,y)*easePlate(355,322,y);
    if(belly) {
      const soft=.26*localLight(x,y,17,green)+.32*light+
        .27*localLight(x,y,37,green)+.15*localLight(x,y,52,green);
      light+=belly*(soft-light);
    }
    const delta=light-green;
    const skin=easePlate(33,93,image[i])*easePlate(7,24,image[i]-image[i+2]);
    shade[k]=delta*skin*(1-.41*easePlate(42,80,Math.abs(delta)));
  }
  plateLights.set(image,shade);
  return shade;
}

function softenPlate(image,frame,definition,belly,r) {
  const index=Math.min(frame,8-frame), g=plateGuides[index];
  const shade=plateIllumination(image),out=new Uint8ClampedArray(image);
  const smoothness=1-definition;
  const capLight=(1-easePlate(.68,.92,r.chest))*(1-easePlate(.6,.81,r.biceps));
  const armLight=.49+.20*Math.max(belly,1-easePlate(.64,.85,r.biceps));
  const legLight=.49+.19*Math.max(belly,1-easePlate(.7,.92,r.thigh));
  const leanChest=1-easePlate(.76,.95,r.chest);
  const pecLight=.53+.21*Math.max(belly,leanChest);
  for(let y=110;y<708;y++) {
    const start=index===2?0:rowValue(y,g.seam,1),end=index===2?480:rowValue(y,g.seam,2);
    const trunk=easePlate(201,232,y)*easePlate(353,324,y);
    const chest=easePlate(122,175,y)*easePlate(249,202,y);
    const crease=index<3?smoothness*leanChest*easePlate(188,214,y)*easePlate(245,221,y):0;
    const cap=(armLight+.055*capLight*easePlate(243,204,y))*easePlate(151-8*capLight,197-15*capLight,y);
    const limbs=cap*easePlate(362,334,y)+legLight*easePlate(422,455,y)*easePlate(704,650,y);
    const profile=index===2?rowValue(y,g.profile):0;
    // Keep the original shadow under the far arm when the abdominal
    // relief is reduced. Otherwise the arm blends into a wider waist.
    const underarm=index===1?easePlate(198,218,y)*easePlate(271,249,y):0;
    const center=g.body+(index===1?-22:index===3?14:0);
    for(let x=0;x<plateW;x++) {
      const j=y*plateW+(frame>4?479-x:x),i=j*4;
      if(!shade[j] || x<1 || x>=plateW-1) continue;
      const torso=profile?easePlate(profile+4,profile-11,x):
        easePlate(start-5,start+8,x)*easePlate(end+5,end-8,x);
      const bellyLight=torso*trunk;
      const weight=smoothness*Math.max(limbs,torso*chest*pecLight,bellyLight*(index>=3?.67:.86+.14*belly));
      const shape=1-((x-center+7)/64)**2-((y-274)/66)**2;
      const soft=bellyLight*belly*clampPlate(shape*29-15,-19,14);

      const grain=(image[i+1]*4-image[i-3]-image[i+5]-image[i+1-4*plateW]-image[i+1+4*plateW]);
      const fine=bellyLight*belly;
      let delta=weight*shade[j]+soft+weight*clampPlate(grain*(.21-.026*fine),-3.3,3.3);
      // Reintroduce a faint trace of the original texture at a three-pixel
      // radius, without restoring the athlete's full abdominal definition.
      if(fine>0 && x>3 && x<plateW-4) {
        const green=i+1,d=12*plateW;
        const texture=image[green]-.25*(image[green-12]+image[green+12]+image[green-d]+image[green+d]);
        delta+=weight*fine*clampPlate(texture*.13,-1,1);
      }
      if(underarm && delta>0) {
        const shadow=easePlate(121,59,image[i+1])*easePlate(175,186,x)*easePlate(197,191,x);
        delta*=1-.76*underarm*shadow;
      }
      if(crease) {
        const shadow=easePlate(180,121,image[i+1])*easePlate(67,111,image[i+1]);
        delta+=torso*crease*shadow*11;
      }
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
  const extra=Math.max(0,(sizes.belly||0)-sizes.waist-6);
  const surface=extra && !sizes.bodyfat?{...sizes,waist:sizes.waist+extra*.55}:sizes;
  return Math.min(100,Math.round(bodyComposition(settings,surface).definition*100/peakPlate));
}

export function originalSurface(image,sizes,frame,settings={model:'m'}) {
  const r=originalProportions(sizes);
  const definition=originalDefinition(settings,sizes);
  if(definition===100 && r.belly<=1) return image;
  return softenPlate(image,frame,definition/100,easePlate(1,1.55,r.belly),r);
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

// When hit testing, trace just the dominant visible sample instead of
// compositing RGB. Coordinates, occlusion and seams are shared with paint.
function profileFabric(image,read,reference,lookup=null) {
  const fabric=lookup?null:new Uint8ClampedArray(image);
  for(let y=281;y<=446;y++) {
    const left=rowValue(y,palmOutline),right=rowValue(y,palmOutline,2);
    // Reconstruct the narrow hidden strip using fabric from the same row.
    // Sample beyond the shadow. Carry the slope of the waist and hem.
    // A thumb can move far from the original seam. Blend between clean
    // cloth above and below it instead of stretching its contact shadow.
    const thumb=easePlate(347,368,y)*easePlate(411,392,y);
    const l=Math.round((1-thumb)*Math.max(205,Math.floor(left)-7)+thumb*203);
    const r=Math.min(Math.ceil(right)+7,Math.floor(rowValue(y,plateGuides[2].profile,4))-5);
    for(let x=l;x<=r+2;x++) {
      const t=easePlate(l,r,x);
      const fold=thumb*easePlate(242,211,x);
      const fabricWeight=t+(1-t)*thumb*easePlate(204,221,x);
      const end=easePlate(446,438,y);
      const blend=easePlate(281,314,y)*end*easePlate(l,l+4-thumb*2,x)*easePlate(r+2,r-2,x);
      const high=easePlate(340,313,y);
      const low=easePlate(396,420,y);
      const a=read(l,Math.round(y+(x-l)*(.18*high+.04*low)));
      const b=read(r,Math.round(y-(r-x)*(.18*high+.04*low)));
      const up=read(Math.min(224,x),349+Math.floor((y-345)*.11));
      const lowEdge=read(Math.min(214,x),400+Math.floor((y-345)*.14));
      const rise=easePlate(360,402,y);
      const depth=-23*easePlate(232,202,x)*easePlate(359,385,y)*easePlate(405,386,y);
      const texture=read(264+Math.floor((x-204)*.35),y);
      const k=read(x,y);
      if(lookup) {
        if(blend>.5) {
          const across=fabricWeight>.5?b:a;
          lookup.set(k,(fold>.5?(rise>.5?lowEdge:up):across)/4);
        }
        continue;
      }
      for(let j=0;j<3;j++) {
        const across=image[a+j]+(image[b+j]-image[a+j])*fabricWeight;
        const along=image[up+j]+(image[lowEdge+j]-image[up+j])*rise+depth;
        const fill=across+(along-across)*fold+.25*thumb*(image[texture+j]-image[b+j]);
        fabric[k+j]+=(fill-image[k+j])*blend;
      }
    }
  }
  // Rebuild the surface behind the forearm up to the elbow. The side
  // illustration has no visible lower back in this region. Use nearby
  // torso and waistband samples, never the arm that covers them.
  for(let y=218;y<=345;y++) {
    const left=Math.floor(rowValue(y,palmOutline))-6;
    // The occluding forearm reaches the silhouette near the waist.
    // Reconstruct to its actual outline, preserving the subpixel edge.
    const lum=x=>{
      const k=read(x,y);
      return reference[k]*.30+reference[k+1]*.59+reference[k+2]*.11;
    };
    let right=274;
    while(right<315 && lum(right+1)>24) right++;
    const rim=Math.max(26,lum(right-2)-12);
    const start=easePlate(218,249,y)*easePlate(345,331,y);
    const skin=read(Math.min(230,left-1),Math.min(318,y));
    for(let x=left;x<=right;x++) {
      const amount=start*easePlate(left,left+6,x);
      const alpha=x>=right-1?clampPlate((lum(x)-12)/rim,0,1):1;
      const t=clampPlate((x-left)/(right-left),0,1);
      const depth=.99+.08*Math.sin(t*Math.PI)-.14*t;
      const hem=y-(321-(x-235)*.213);
      const band=read(222,Math.round(325+clampPlate(hem,1,28)));
      const fabricWeight=easePlate(-1.4,1.7,hem);
      const k=read(x,y);
      if(lookup) {
        if(amount>.5) lookup.set(k,alpha<.5?-1:(fabricWeight>.5?band:skin)/4);
        continue;
      }
      for(let j=0;j<3;j++) {
        const torso=image[skin+j]*depth;
        const layer=torso+(image[band+j]*(.96+.1*t)-torso)*fabricWeight;
        const dst=layer*alpha+(1-alpha)*(10+j*3);
        fabric[k+j]+=(dst-fabric[k+j])*amount;
      }
    }
  }
  return fabric;
}

// Trace the actual profile edge. Soften the small ridges of the abs on
// a fuller waist and the corner between the shorts and the upper thigh.
// Only a narrow band along the exterior moves, leaving the arm intact.
function abdomenEdge(image,read,round,lean) {
  const edge=new Float32Array(plateH),diff=new Float32Array(plateH);
  if(!round && !lean) return diff;
  const light=k=>image[k]*.3+image[k+1]*.6+image[k+2]*.1;
  for(let y=141;y<=471;y++) {
    let x=178;
    const limit=58-21*easePlate(310,330,y);
    while(x<238 && light(read(x,y))<limit) x++;
    const a=light(read(x-1,y)),b=light(read(x,y));
    edge[y]=x-1+(limit-a)/Math.max(1,b-a);
  }
  for(let y=168;y<=445;y++) {
    let soft=0;
    const radius=13+Math.round(12*easePlate(315,364,y)*easePlate(442,414,y));
    for(let k=1-radius;k<radius;k++) soft+=edge[y+k]*(radius-Math.abs(k))/(radius*radius);
    const chest=lean*easePlate(168,194,y)*easePlate(254,230,y);
    const abdomen=round*easePlate(217,242,y)*easePlate(445,421,y);
    diff[y]=(edge[y]-soft)*Math.max(chest,abdomen);
  }
  return diff;
}

// On a larger arm the small notch above the forearm in the athletic
// illustration would be enlarged as well. Limit it at the silhouette.
// The inner contour, hands, elbow centre and texture stay on the same axis.
function plateArmEdges(image,read,r) {
  const scale=Math.max(easePlate(1.04,1.32,r.biceps),easePlate(1.04,1.32,r.forearm),
    .55*easePlate(.14,.46,Math.abs(r.shoulders-r.biceps)));
  if(!scale) return null;
  const light=k=>image[k]*.30+image[k+1]*.59+image[k+2]*.11;
  return [-1,1].map(side=>{
    const distance=new Float32Array(400),shift=new Float32Array(400);
    const at=(x,y)=>read(side<0?x:plateW-1-x,y);
    for(let y=139;y<=371;y++) {
      let x=0;
      while(x<212 && light(at(x,y))<49) x++;
      const a=light(at(x,y)),b=x?light(at(x-1,y)):0;
      distance[y]=x-1+(49-b)/Math.max(1,a-b);
    }
    for(let y=165;y<=345;y++) {
      const radius=25;
      let avg=0;
      for(let d=1-radius;d<radius;d++) avg+=distance[y+d]*(radius-Math.abs(d))/(radius*radius);
      shift[y]=scale*easePlate(165,193,y)*easePlate(344,310,y)*clampPlate(distance[y]-avg,-5,5);
    }
    return {distance,shift};
  });
}

// Painting and tapping share the same inverse projection. Apply the
// silhouette corrections in source space, before sampling either layer.
function plateProjection(sizes,frame,reference) {
  const r=originalProportions(sizes);
  if(Object.values(r).every(value=>Math.abs(value-1)<1e-8)) return null;
  const mirrored=frame>4,index=mirrored?8-frame:frame;
  const outline=plateOutline(r,plateGuides[index],index);
  const read=(x,y)=>(y*plateW+(mirrored?plateW-1-x:x))*4;
  const arms=index===2?null:plateArmEdges(reference,read,r);
  const edge=index===2?abdomenEdge(reference,read,easePlate(1,1.4,r.belly),1-easePlate(.74,.96,r.chest)):null;
  function slice(y) {
    const map=outline(y);
    if(!arms && !edge) return map;
    return (x,p)=>{
      map(x,p);
      if(arms && p[1]>165 && p[1]<345) {
        const col=p[0],left=col<240;
        const {distance,shift}=arms[left?0:1];
        const k=Math.floor(p[1]),f=p[1]-k;
        const d=(left?col:plateW-1-col)-(distance[k]+(distance[k+1]-distance[k])*f);
        if(d<26) p[0]+=(left?1:-1)*(shift[k]+(shift[k+1]-shift[k])*f)*easePlate(26,4,d);
      }
      if(edge && p[1]>168 && p[1]<445 && p[0]<222) {
        const k=Math.floor(p[1]);
        p[0]+=(edge[k]+(edge[k+1]-edge[k])*(p[1]-k))*easePlate(222,204,p[0]);
      }
    };
  }
  return {index,mirrored,read,slice};
}
function profileMix(dx,dy,x,y) {
  if(Math.abs(dx-x)>3.5 || Math.abs(dy-y)>3.5) return 1;
  return easePlate(0,3.5,Math.hypot(dx-x,dy-y));
}

// Return the visible source pixel. When a hand moves away from the
// waist in profile, the uncovered area belongs to the flank or shorts.
export function originalLocator(reference,sizes,frame) {
  const plane=plateProjection(sizes,frame,reference);
  let row,scan,occlusion;
  const p=[0,0,0,0,0];
  return (x,y)=>{
    if(!Number.isInteger(x) || !Number.isInteger(y) || x<0 || x>=plateW || y<0 || y>=plateH) return -1;
    if(!plane || y<115) return y*plateW+x;
    const {index,mirrored,read,slice}=plane;
    if(row!==y) {row=y;scan=slice(y);}
    if(mirrored) x=plateW-1-x;
    scan(x,p);
    let [u,v]=p;
    if(index===2 && p[4] && v<525 && x>148 && x<342) {
      const mix=profileMix(u,v,p[2],p[3]);
      const near=p[4]*profileArmCoverage(p[2],p[3]);
      if(mix*near>.5) {
        u+=(p[2]-u)*mix;
        v+=(p[3]-v)*mix;
      } else if(mix*(1-near)>.5 && v>=217 && v<=447 && u>=198 && u<=317) {
        if(!occlusion) {
          occlusion=new Map();
          profileFabric(null,read,reference,occlusion);
        }
        const pixel=read(Math.round(u),Math.round(v));
        return occlusion.get(pixel)??pixel/4;
      }
    }
    const col=clampPlate(Math.round(u),0,plateW-1),line=clampPlate(Math.round(v),0,plateH-1);
    return read(col,line)/4;
  };
}

// Trace contours against the original lighting for both the bare and
// coloured images. Changing the heat must never change the silhouette.
export function originalPixels(image,sizes,frame,reference=image) {
  const plane=plateProjection(sizes,frame,reference);
  if(!plane) return image;
  const {index,mirrored,read,slice}=plane;
  const out=new Uint8ClampedArray(image.length),p=[0,0,0,0,0];
  out.set(image.subarray(0,115*plateW*4));
  const layer=index===2?profileFabric(image,read,reference):image;
  for(let y=115;y<plateH;y++) {
    const map=slice(y);
    for(let x=0;x<plateW;x++) {
      map(x,p);
      const dx=clampPlate(p[0],0,plateW-1.0001),dy=clampPlate(p[1],0,plateH-1.0001);
      const x0=Math.floor(dx),y0=Math.floor(dy);
      const i=read(x0,y0),j=i+(mirrored?-4:4),dest=read(x,y);
      const fx=dx-x0,fy=dy-y0;
      for(let k=0;k<3;k++) {
        const a=layer[i+k]+(layer[j+k]-layer[i+k])*fx;
        const b=layer[i+k+plateW*4]+(layer[j+k+plateW*4]-layer[i+k+plateW*4])*fx;
        out[dest+k]=a+(b-a)*fy;
      }
      out[dest+3]=255;
      if(index===2 && p[4] && dy<525 && x>148 && x<342) {
        const a=p[4]*profileArmCoverage(p[2],p[3]);
        if(!a && (dy<217 || dy>447 || dx<204 || dx>316)) continue;
        const xx=Math.floor(p[2]),yy=Math.floor(p[3]);
        const ix=read(xx,yy),jx=ix+(mirrored?-4:4);
        const u=p[2]-xx,v=p[3]-yy;
        const mix=profileMix(dx,dy,p[2],p[3]);
        // A re-positioned forearm covers a strip of reconstructed skin
        // in profile. Restore soft contact shading on the far surface
        // only, following the actual elbow and wrist on the near layer.
        let shadow=0;
        if(a<1 && p[3]>205 && p[3]<367 && reference[i]>55 && reference[i]-reference[i+2]>12) {
          const before=p[2]-rowValue(p[3],palmOutline);
          const after=rowValue(p[3],palmOutline,2)-p[2];
          const shade=.18*easePlate(-16,1,before)*easePlate(6,0,before)
            +.1*easePlate(-12,1,after)*easePlate(6,0,after);
          shadow=shade*easePlate(205,243,p[3])*easePlate(367,334,p[3]);
        }
        for(let k=0;k<3;k++) {
          const above=image[ix+k]+(image[jx+k]-image[ix+k])*u;
          const below=image[ix+k+plateW*4]+(image[jx+k+plateW*4]-image[ix+k+plateW*4])*u;
          const hand=above+(below-above)*v;
          const front=image[i+k]+(image[j+k]-image[i+k])*fx;
          const back=image[i+k+plateW*4]+(image[j+k+plateW*4]-image[i+k+plateW*4])*fx;
          const src=front+(back-front)*fy;
          const bg=out[dest+k]*(1-shadow);
          out[dest+k]=src+(bg+(hand-bg)*a-src)*mix;
        }
      }
    }
  }
  return out;
}
