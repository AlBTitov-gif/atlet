// Tie material coordinates to vertex IDs of the fitted reference body. Changing
// a measurement moves those same vertices and never reprojects a flat picture
// onto the screen. The left/right halves of each plate are anterior/posterior.
// Rows are [reference y, plate y, reference centre, plate centre, width ratio].
// Units: the 536×816 orthographic fit view and the 724×1086 half-plate.
import { characterSettings,figureMeasurements } from '../character.js';
import { buildBody,surfaceNormals } from './sculpt.js';

const registration={
  m:{
    center:360,
    trunk:[
      [100,129,0,0,1.27],[138,184,0,0,1.26],[153,209,0,0,1.22],
      [180,236,0,0,1.27],[210,274,0,0,1.26],[240,302,0,0,1.27],
      [253,319,0,0,1.275],[279,359,0,0,1.34],[303,384,0,0,1.31],
      [334,420,0,0,1.28],[355,445,0,0,1.205],[375,467,0,0,1.19],
      [410,522,0,0,1.28],[440,561,0,0,1.31],[472,604,0,0,1.32],
      [480,625,46,62,1.32],[510,658,46,66,1.28],[540,690,49,68,1.38],
      [565,713,52,68,1.42],[589,735,58,71,1.53],[600,755,61,75,1.46],
      [630,793,65,86,1.37],[660,845,65,89,1.53],[695,901,68,95,1.46],
      [732,960,69,97,1.46],[757,1006,69,99,1.55],[784,1042,69,105,1.43],[800,1063,69,105,1.43],
    ],
    arm:[
      [140,184,0,0,1.26],[160,214,0,0,1.22],[183,239,0,0,1.24],
      [205,265,94,116,1.22],[230,292,102,127,1.12],[250,317,107,133,1.15],
      [266,342,116,140,1.32],[280,361,123,151,1.34],[295,377,132,164,1.36],
      [310,395,140,173,1.36],[334,422,149,184,1.46],[347,438,156,191,1.51],
      [374,466,173,207,1.60],[390,487,184,221,1.66],[411,515,198,238,1.33],
      [433,548,210,257,1.39],[448,571,213,266,1.28],[484,623,232,283,1.18],
    ],
  },
  f:{
    center:363,
    trunk:[
      [100,132,0,0,1.31],[142,187,0,0,1.29],[155,207,0,0,1.31],
      [188,251,0,0,1.32],[212,282,0,0,1.31],[250,334,0,0,1.27],
      [271,365,0,0,1.29],[285,381,0,0,1.29],[300,402,0,0,1.29],
      [324,440,0,0,1.34],[350,465,0,0,1.31],[396,522,0,0,1.31],
      [445,581,0,0,1.32],[462,609,0,0,1.32],[468,619,46,62,1.34],
      [510,670,47,65,1.32],[544,707,48,65,1.35],[569,742,51,67,1.35],
      [586,760,54,70,1.37],[608,796,61,81,1.27],[641,841,63,85,1.37],
      [683,893,64,85,1.43],[727,956,65,87,1.36],[763,1005,64,87,1.45],
      [785,1038,65,89,1.34],[800,1060,65,89,1.34],
    ],
    arm:[
      [140,183,0,0,1.30],[162,216,0,0,1.30],[191,253,0,0,1.33],
      [207,276,82,111,1.24],[221,293,88,116,1.18],[249,334,93,125,1.25],
      [271,364,103,141,1.29],[283,379,109,149,1.32],[299,399,118,161,1.36],
      [323,431,129,176,1.39],[332,442,133,179,1.42],[350,466,142,190,1.37],
      [365,482,150,201,1.43],[394,519,166,224,1.41],[412,545,181,244,1.37],
      [432,569,187,253,1.38],[448,590,194,259,1.27],[476,628,212,282,1.29],
    ],
  },
};

function mapStrip(rows,x,y) {
  let i=1;
  while(i<rows.length-1 && y>rows[i][0]) i++;
  const a=rows[i-1], b=rows[i];
  const t=(y-a[0])/(b[0]-a[0]);
  const mix=k=>a[k]+(b[k]-a[k])*t;
  return [mix(3)+(x-mix(2))*mix(4),mix(1)];
}

const plateMap=new WeakMap();
const naturalMap=new WeakMap();

// A second calibration for the relaxed, untrained surface. These plates use
// the two 512×768 orthographic views generated from the current neutral pose.
export function naturalCoordinates(model,body,surface) {
  if(naturalMap.has(body)) return naturalMap.get(body);
  const c=characterSettings({model,autoBuild:true});
  const values=model==='m'?{height:178,weight:86}:{height:166,weight:70};
  const sizes=figureMeasurements(c,{values});
  const {positions:p}=buildBody(c,sizes,body,surface);
  const normals=surfaceNormals(p,surface);
  const coords=new Float32Array(p.length);
  const scale=768/(sizes.height*1.065);
  for(let i=0;i<p.length;i+=3) {
    const y=384+(.505*sizes.height-p[i+1])*scale;
    if(y<84 || y>755) continue;
    const x=p[i]*scale;
    const stretch=Math.max(0,1-Math.abs(y-227)/56);
    const center=Math.max(0,1-Math.abs(x)/80);
    const chest=model==='m'?stretch*center:0;
    coords[i]=(256+x*(1+.028*chest))/1024;
    coords[i+1]=(y-1.4*chest)/768;
    coords[i+2]=normals[i+2];
  }
  naturalMap.set(body,coords);
  return coords;
}

export function detailCoordinates(model,body,surface) {
  if(plateMap.has(body)) return plateMap.get(body);
  const c=characterSettings({model,build:'fit'});
  const sizes=figureMeasurements(c);
  const {positions:p}=buildBody(c,sizes,body,surface,true);
  const normals=surfaceNormals(p,surface);
  const coords=new Float32Array(p.length);
  const plate=registration[model], scale=816/(sizes.height*1.065);
  for(let i=0;i<p.length;i+=3) {
    const y=408+(.505*sizes.height-p[i+1])*scale;
    if(y<95 || y>800) continue;
    const sign=Math.sign(p[i]),x=Math.abs(p[i])*scale;
    const weight=surface.parts[i/3*4]/255;
    const t=Math.max(0,Math.min(1,(weight-.12)/.55));
    const torso=mapStrip(plate.trunk,x,y);
    const arm=t?mapStrip(plate.arm,x,y):torso;
    // Align the pectoral landmarks without stretching the sternum or axilla.
    const chest=model==='m' && normals[i+2]>0 && y>194 && y<285?
      10.1*Math.sin(Math.min(1,x/84)*Math.PI)*Math.exp(-(((y-239)/24)**2)):0;
    const X=torso[0]+(arm[0]-torso[0])*t+chest*(1-t),Y=torso[1]+(arm[1]-torso[1])*t;
    coords[i]=(plate.center+sign*X)/1448;
    coords[i+1]=Y/1086;
    coords[i+2]=normals[i+2];
  }
  plateMap.set(body,coords);
  return coords;
}
