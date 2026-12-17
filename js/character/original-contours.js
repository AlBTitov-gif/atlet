import { plateCurve } from './original.js';

// All landmarks are on the original plates. Mirror just the coordinates
// on the last three views. Never mirror the actual drawing or its light.
const deltoids=[
  [[[119,195],[128,205],[135,207],[145,202],[157,197],[166,188],[177,173],[188,159],[194,149],[195,141]]],
  [[[160,191],[168,199],[175,197],[180,188],[192,171],[211,147],[216,141]],
   [[275,140],[283,167],[295,184],[305,194],[320,199],[337,204],[344,199],[350,188]]],
  [],
  [[[155,181],[162,186],[176,192],[191,187],[205,170],[211,153],[213,142]],
   [[296,142],[302,174],[311,187],[324,192],[337,184],[341,177]]],
  [[[121,186],[130,192],[142,194],[154,192],[165,188],[178,175],[185,165],[186,141]]]
];
const frontChest=[[165,198],[171,207],[179,216],[190,220],[205,220],[219,218],[230,213],[237,207]];
const obliqueChest=[[176,195],[181,204],[190,214],[201,218],[212,216],[228,208],[242,217],[257,220],[269,219],[282,213],[292,199]];
const elbowFolds=[
  [[[78,251],[94,258],[109,265],[116,267],[131,261],[146,252]]],
  [[[124,254],[142,257],[160,265],[171,263],[184,256],[197,249]],
   [[316,248],[332,255],[348,263],[355,264],[369,256],[383,249]]],
  [],
  [[[113,255],[125,258],[145,263],[162,272],[174,271],[185,266]],
   [[321,268],[340,264],[355,263],[370,255],[393,251]]],
  [[[78,257],[94,266],[106,273],[119,274],[135,269],[151,265]]]
];
const collar=[
  [[203,114],[209,125],[215,138],[223,144],[230,146],[237,151]],
  [[198,130],[215,139],[232,149],[243,147],[262,144],[273,139],[280,125],[285,114]],
  [[214,156],[232,141],[246,135],[260,132],[274,128],[284,117]],
  [[210,126],[226,119],[248,121],[270,124],[286,121]],
  [[205,114],[224,117],[240,119]]
];

// Trace the shadow of each armpit, including the partly hidden arm
// and the front edge of the biceps on oblique views.
const armFolds=[
  {left:[[179,163],[191,162],[204,166],[220,163],[240,160],[264,155]],
   split:[[193,128],[206,132],[216,132],[232,123],[248,114],[267,104]]},
  {left:[[175,179],[192,176],[201,177],[208,182],[217,188],[230,187],[247,188],[255,190],[275,189]],
   right:[[177,295],[194,296],[211,300],[225,305],[238,309],[244,314],[259,315]],
   near:[[192,340],[206,333],[215,336],[228,341],[244,349],[255,355],[264,358]]},
  null,
  {left:[[182,210],[198,212],[209,210],[221,207],[233,202],[246,195],[256,185]],
   right:[[178,337],[195,329],[205,325],[215,322],[228,318],[238,315],[256,311]],
   split:[[184,165],[198,165],[215,159],[238,148],[258,137],[270,129]]},
  {left:[[180,166],[193,162],[216,166],[228,165],[248,157],[268,151]]}
];
const calfFolds=[
  [[[144,537],[158,542],[175,556],[186,558],[205,543]]],
  [[[175,541],[186,546],[199,555],[213,554],[232,542]],
   [[266,551],[283,556],[292,551],[301,541],[315,535],[330,542]]],
  [[[211,548],[226,554],[242,555],[254,546],[268,533],[277,535],[296,541]]],
  [[[171,551],[181,553],[194,543],[208,535],[220,540],[234,549]],
   [[270,548],[284,541],[297,534],[308,536],[319,544],[337,550]]],
  [[[144,553],[163,547],[174,539],[187,534],[205,544]]]
];
const thighBoundary=[null,[[475,310],[510,307],[521,304],[535,298],[545,292],[560,285]],
  [[475,264],[510,263],[525,262],[538,259],[552,254],[561,253]],
  [[475,194],[511,194],[526,192],[540,189],[549,185],[558,179]]];
const lumbar=[
  [[250,179],[264,200],[282,216],[301,223],[320,218]],
  [[255,172],[268,186],[284,200],[298,209],[309,205],[322,192]],
  [[250,311],[265,295],[282,278],[294,270],[322,275]]
];

export function originalContours(source,zone,opacity,keys,angle) {
  const view=Math.min(angle,360-angle)/45;
  const at=(x,y)=>480*y+(angle>180?479-x:x);
  const k=name=>keys.indexOf(name);
  const shoulder=k('shoulders'),chest=k('chest'),back=k('back'),core=k('core');
  const biceps=k('biceps'),triceps=k('triceps'),forearm=k('forearms');
  const profile=view===2,oblique=view===1 || view===3;
  const rear=view>=3;
  const folds=armFolds[view];
  const center=view===0?474:479;
  for(let y=114;y<=285;y++) {
    if(profile && y>178) break;
    const left=folds?plateCurve(y,folds.left):0;
    const right=oblique?plateCurve(y,folds.right):center-left;
    const outer=folds?.split?plateCurve(y,folds.split):0;
    const inner=view===1?plateCurve(y,folds.near):450;
    for(let x=69;x<=409;x++) {
      const i=at(x,y),key=zone[i];
      if(source[i*4]<43 || source[4*i]-source[4*i+2]<9) continue;
      if(!key && (y>152 || y<116 || x<160 || x>328)) continue;
      const far=x<238;
      const col=oblique || profile || far?x:center-x;
      const side=oblique && !far?1:0;
      if(y<153 && y<plateCurve(col,collar[view])) {
        zone[i]=0;opacity[i]=0;continue;
      }
      if(y<=152) opacity[i]=255;
      if(profile) {
        const top=132+.011*(x-255)**2;
        const edge=290-.031*(y-159)**2;
        const cap=195-21*((x-251)/31)**2;
        if(y>=top && x<=edge && y<=cap) zone[i]=shoulder;
        else if(y<168) zone[i]=x<246?chest:back;
        continue;
      }
      // Follow each shoulder over the upper arm and around the chest.
      if(y<=207 && y>=141) {
        const cap=plateCurve(col,deltoids[view][side]);
        const crest=141+Math.min(4,Math.abs((far?x:479-x)-164)*.11);
        if(y>=crest && y<=cap) {zone[i]=shoulder;continue;}
      }
      if(y<=151) {
        const start=view===0?144+.002*(col-185)**2:144-.075*(col-244);
        zone[i]=rear || y<start?back:chest;
        continue;
      }
      if(y>=(rear?180:184) && (x<left || x>right)) {
        const elbow=plateCurve(col,elbowFolds[view][side]);
        const front=rear?x<outer:view===1?x<=inner:col>=outer;
        zone[i]=y>=elbow?forearm:front?biceps:triceps;
      } else if(!rear) {
        const border=plateCurve(col,view===0?frontChest:obliqueChest);
        const farPectoral=oblique && x<216;
        zone[i]=y<=border || (farPectoral && y<213)?chest:core;
      } else if(y<251 || key===triceps || key===biceps) zone[i]=back;
    }
  }

  if(rear) for(let y=251;y<=323;y++) {
    const left=plateCurve(y,lumbar[view-3]);
    const right=view===3?plateCurve(y,lumbar[2]):479-left;
    for(let x=175;x<=310;x++) {
      const i=at(x,y);
      if(zone[i]===core || zone[i]===back) zone[i]=x<left || x>right?core:back;
    }
  }

  // Front: keep the kneecap inside the quadriceps until the shin.
  // Rear: wrap the two heads of the calf around the fold of the knee.
  const calves=k('calves'),front=k('quads'),backLeg=k('hamstrings');
  for(let y=480;y<=582;y++) {
    const divide=view===0?480:view===4?0:plateCurve(y,thighBoundary[view]);
    for(let x=135;x<=344;x++) {
      const i=at(x,y);
      if(zone[i]!==front && zone[i]!==backLeg && zone[i]!==calves) continue;
      const col=oblique || profile || x<238?x:(view===0?472:479)-x;
      const side=oblique && x>=238?1:0;
      const edge=plateCurve(col,calfFolds[view][side]);
      zone[i]=y>=edge?calves:x<=divide?front:backLeg;
    }
  }
}
