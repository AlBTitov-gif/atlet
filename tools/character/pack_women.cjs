// Authoring only. Run with Node and sharp on the transparent PNG
// turnaround sheets. The editor needs only the finished WebP assets.
const sharp=require('sharp');
const path=require('node:path');
const output=name=>path.resolve(__dirname,'../../assets/character/woman-'+name+'.webp');
const clamp=t=>Math.max(0,Math.min(1,t));
function curve(x,points) {
  let i=2;
  while(i<points.length-2 && points[i]<x)i+=2;
  const t=clamp((x-points[i-2])/(points[i]-points[i-2]));
  return points[i-1]+t*(points[i+1]-points[i-1]);
}
const centers=[275,444,761,1097,1259];
const bounds=[[0,575],[100,713],[610,909],[785,1400],[956,1536]];
// Trace the lower hairline, keeping forehead, ears and nape independent.
const roots=[
  [228,76,237,79,240,56,253,43,275,37,298,42,310,55,315,80,322,76],
  [389,48,403,34,421,40,436,45,464,88,473,79,485,76,492,94,480,118,510,118],
  [705,44,716,37,727,42,743,72,755,87,767,76,778,77,782,91,779,106,783,125,846,125],
  [1033,72,1046,96,1053,79,1062,84,1066,107,1082,127,1112,132,1132,120,1164,116],
  [1206,72,1218,77,1228,110,1235,123,1261,130,1284,121,1299,78,1313,72]
];
const armEdges=[
 [[182,194,225,182,285,188,340,175,450,143],[184,356,225,366,285,359,340,375,450,410]],
 [[187,396,230,364,264,346,294,349,330,363,405,337,470,299],[188,506,222,504,275,505,340,525,410,541,470,575]],
 [[176,775,200,742,234,722,257,729,280,750,317,752,365,757,418,758,463,762,490,754,545,745,590,752],
  [180,797,219,818,277,813,335,803,405,804,484,790,540,803,583,789]],
 [[187,1040,212,1055,260,1056,293,1049,355,1018,400,1005,480,972],[190,1166,237,1192,272,1183,304,1171,315,1169,340,1167,375,1170,448,1205,480,1226]],
 [[183,1181,224,1169,281,1176,345,1154,428,1138,475,1125],[182,1338,239,1351,285,1344,343,1372,438,1380,475,1393]]
];
// Upper and lower lip contours, sampled in the source sheet.
const lips=[
  [[258,120,266,118,271,116,275,117,280,116,284,118,292,120],[258,120,266,124,275,126,285,124,292,120]],
  [[395,122,400,119,404,120,409,118,424,122],[395,122,403,127,411,127,424,122]],
  [[697,118,699,115,706,117,714,120],[697,118,701,123,705,123,714,120]]
];
function lipWeight(view,x,y) {
  if(view>2||y<112||y>131)return 0;
  const [a,b]=lips[view];
  if(x<a[0]||x>b.at(-2))return 0;
  return clamp((Math.min(y-curve(x,a),curve(x,b)-y)+.65)/1.8);
}
const chest=1,back=2,shoulder=3,biceps=4,triceps=5,forearm=6,core=7,
  glutes=8,quads=9,hamstrings=10,calves=11;
// Top of each hamstring follows the actual gluteal fold rather than
// the hem. Separate traces for the two legs and the oblique view.
const fold=[
  null,null,
  [774,533,800,550,818,548,842,529],
  [985,519,1013,529,1042,543,1069,549,1091,548,1105,538,1121,544,1151,548,1170,545,1202,528],
  [1140,518,1178,537,1207,544,1225,545,1241,542,1259,532,1275,542,1295,545,1317,544,1339,539,1374,519]
];
function muscle(v,x,y,cloth) {
  if(y<158 || y>950+7*Math.cos(x/23))return 0;
  const dx=Math.abs(x-centers[v]);
  const [a,b]=armEdges[v],l=curve(y,a),r=curve(y,b);
  const side=v===2;
  const arm=side?x>=l&&x<=r&&!cloth:x<l||x>r;
  if(arm && y<610) {
    // At 90 degrees the near hand lies in front of the upper thigh.
    const wrist=side?480-.11*(x-776):490-.56*(dx-(v===1||v===3?192:208));
    if(y>=wrist)return 0;
    const edge=side?x<779:x<l;
    const dist=side?Math.abs(x-776):Math.abs(x-(edge?l:r));
    const cap=side?258-.013*dist*dist:260-.02*(dist-23)**2;
    if(y<cap)return shoulder;
    const elbow=(v===0||v===2?349:361)+.22*(dist-19);
    if(y>elbow)return forearm;
    if(side)return x<curve(y,[223,783,271,790,339,783,366,778])?biceps:triceps;
    if(v===0)return dist<42+5*Math.sin((y-251)/37)?biceps:triceps;
    if(v===4)return dist<42+6*Math.sin((y-251)/40)?triceps:biceps;
    if(v===1)return edge||dist<35?biceps:triceps;
    return !edge||dist<39?triceps:biceps;
  }
  if(y<185-dx*.24 && !cloth && dx<56)return 0;
  if(y<334+dx*.055+(v===3||v===4?10:0)) {
    if(v===2)return x<764?chest:back;
    if(v===0||v===1)return chest;
    return back;
  }
  const belt=v>=3?curve(dx,[0,434,35,430,72,421,120,411]):curve(dx,[0,449,32,445,72,432,120,420]);
  if(y<belt)return v<3?core:back;
  if((v>=3||side&&x>774) && y<curve(x,fold[v]))return glutes;
  const kneeX=side?759:v===3?(x<1100?1041:1152):centers[v]+(x<centers[v]?-1:1)*(v===0?63:69);
  const knee=(v<2?720:732)+(v>=3?8:13)*Math.cos(Math.min(3,Math.abs(x-kneeX)/16));
  if(y>=knee)return calves;
  if(side)return x<curve(y,[461,777,520,766,612,762,730,768])?quads:hamstrings;
  if(v===1 && x>curve(y,[435,506,566,524,723,519]))return hamstrings;
  if(v===3 && x<curve(y,[430,1032,542,1017,569,1012,596,1013,634,1022,677,1030,735,1039]))return quads;
  return v<3?quads:hamstrings;
}
async function source(name) {
  const {data,info}=await sharp(path.join(process.argv[2],name+'.png')).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  if(info.width!==1536||info.height!==1024)throw Error('Unexpected size for '+name);
  return data;
}
// The generated kit sheets have the same standing pose but slightly
// different horizontal offsets. Keep the original head, limbs and feet.
// Only the waist-to-thigh strip, including the occluding profile hand,
// comes from the fitted kit. Blend alpha as well as colour at both joins.
const kitOffset=[0,47,32,55,60];
function fitKit(raw,kit,v) {
  const centre=centers[v],exposure=[.105,.085,.066];
  for(let y=362;y<665;y++) {
    const fade=clamp(Math.min((y-362)/32,(665-y)/51));
    const weight=fade*fade*(3-2*fade);
    const half=curve(y,[362,85,408,98,462,120,515,131]);
    const shift=kitOffset[v];
    const left=v===1?curve(y,[362,359,422,344,515,319]):
      v===3?curve(y,[362,1016,417,1002,515,977]):centre-half;
    for(let x=Math.round(left);x<=centre+half;x++) {
      const k=(y*1536+x)*4,j=k-shift*4;
      const a=raw[k+3]*(1-weight),b=kit[j+3]*weight;
      raw[k+3]=Math.round(a+b);
      if(!raw[k+3])continue;
      // Match the source exposure in skin without darkening the fabric.
      const warm=clamp((kit[j]-kit[j+2]-18)/50);
      for(let c=0;c<3;c++) {
        const sample=kit[j+c]*(1-warm*exposure[c]);
        raw[k+c]=Math.round((a*raw[k+c]+b*sample)/(a+b));
      }
    }
  }
}
// The lossless RGB index stores muscle, material and local tint weight.
// Colour and hit testing share one outline, including the mirrored views.
async function packPlates() {
  const base=await source('womanBase'),turns=await source('womanTurns');
  const kit=[await source('womanTangaBase'),await source('womanTangaTurns')];
  const width=480,height=800;
  for(let v=0;v<=4;v++) {
    const src=v%2?turns:base,[left,right]=bounds[v];
    const raw=Buffer.from(src);
    fitKit(raw,kit[v%2],v);
    for(let i=0;i<raw.length;i+=4) {
      const x=i/4%1536;
      raw[i+3]=x<left||x>=right?0:Math.round(255*clamp((raw[i+3]-38)/205));
    }
    const scale=.76;
    const start=centers[v]-316;
    const data=await sharp(raw,{raw:{width:1536,height:1024,channels:4}})
      .extend({left:60,right:60,top:0,bottom:0,background:'#00000000'}).png().toBuffer();
    const rgb=await sharp(data).extract({left:start+60,top:0,width:632,height:1024})
      .resize(480,778,{fit:'fill'}).extend({left:0,right:0,top:4,bottom:18,background:'#00000000'}).raw().toBuffer();
    const map=Buffer.alloc(width*height*3);
    for(let i=0;i<width*height;i++) {
      const x=start+(i%width+.5)/scale,y=(Math.floor(i/width)-3.5)/scale;
      const k=i*4;
      if(!rgb[k+3])continue;
      const warm=rgb[k]-rgb[k+2];
      const kitArea=y>158 && (y<377 || (y>=405 && y<548)) && Math.abs(x-centers[v])<135;
      const garment=kitArea?clamp((28-warm)/30):0;
      const hair=y<139?clamp((curve(x,roots[v])-y+4)/9)*clamp((68-warm)/29):0;
      const lip=lipWeight(v,x,y);
      const part=lip?5:hair?4:garment?(y<377?2:3):1;
      map[3*i]=muscle(v,x,y,garment>.5);
      map[3*i+1]=part;
      map[3*i+2]=Math.round(255*(lip||hair||garment||1));
    }
    await sharp(rgb,{raw:{width,height,channels:4}}).webp({quality:95,alphaQuality:96,effort:5}).toFile(output('tanga-'+v));
    await sharp(map,{raw:{width,height,channels:3}}).webp({lossless:true,effort:5}).toFile(output('tanga-zones-'+v));
  }
}

// Eye-level hair anchors in plate coordinates for the five unique views.
const cuts=[
 [
  [[198,54,208,92,240,175,272,253,282,296],[7,16,43,155,72,245]],
  [[194,337,201,363,224,448,254,519,268,559,282,599],[6,18,42,148,62,188,77,228,97,279]],
  [[183,629,206,693,232,751,248,790,261,820,288,922],[7,15,37,115,61,181,74,230,101,288]],
  [[190,959,206,1017,218,1035,284,1217],[7,15,62,184,78,235,104,285]],
  [[199,1257,240,1379,281,1500],[7,15,62,191,103,288]]
 ],[
  [[187,27,210,97,240,165,270,235,293,302],[7,346,35,411,76,523,118,620]],
  [[188,326,197,352,209,395,247,443,297,601],[7,341,35,408,83,541,119,618]],
  [[190,634,218,668,237,712,298,917],[7,338,35,406,80,532,118,621]],
  [[187,945,209,989,296,1215],[7,338,65,476,118,620]],
  [[188,1238,240,1374,292,1510],[7,340,65,476,118,620]]
 ],[
  [[197,43,209,78,240,160,271,243,283,273],[7,659,34,750,69,836,115,968]],
  [[191,316,200,339,218,383,263,506,282,540,308,595],[6,659,35,745,65,811,149,979]],
  [[186,624,211,661,246,751,282,842,317,943],[7,661,35,724,62,808,95,879,152,1004]],
  [[188,958,211,989,264,1117,308,1222],[7,661,65,817,100,884,152,1010]],
  [[198,1273,240,1380,282,1487],[7,657,65,817,102,890,154,1015]]
 ]
];
async function packHair() {
  const src=await source('womanHair');
  const width=160*2*5,height=160*2*3;
  const atlas=Buffer.alloc(width*height*4);
  for(const [row,views] of cuts.entries())for(const [v,[xs,ys]] of views.entries()) {
    for(let i=0;i<320;i++)for(let j=0;j<320;j++) {
      const x=160+(i+.5)/2,y=(j+.5)/2;
      if(x<xs[0]||x>xs.at(-2)||y<ys[0]||y>ys.at(-2))continue;
      const sx=Math.round(curve(x,xs)),sy=Math.round(curve(y,ys));
      const p=4*(sx+sy*1536),k=4*(i+320*v+(j+320*row)*width);
      const alpha=clamp((src[p+3]-19)/225)*clamp((xs.at(-2)-x)*.7);
      // The rear three-quarter cut hides the loose strand behind the cheek.
      if(row===2 && v===3 && x<197 && y>66)continue;
      if(!alpha)continue;
      const value=src[p+1];
      atlas[k]=atlas[k+1]=atlas[k+2]=value;atlas[k+3]=Math.round(255*alpha);
    }
  }
  await sharp(atlas,{raw:{width,height,channels:4}}).webp({quality:95,alphaQuality:96,effort:5}).toFile(output('hair'));
}
Promise.all([packPlates(),packHair()]).catch(error=>{console.error(error);process.exitCode=1;});
