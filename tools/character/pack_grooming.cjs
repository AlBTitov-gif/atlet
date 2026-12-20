// Authoring tool only: node tools/character/pack_grooming.cjs <PNG directory>
// The runtime uses the fitted WebP and needs no image processing libraries.
const sharp=require('sharp');
const path=require('node:path');
const output=path.resolve(__dirname,'../../assets/character/grooming.webp');
const clamp=t=>Math.max(0,Math.min(1,t));
function curve(x,points) {
  let i=2;
  while(i<points.length-2 && points[i]<x)i+=2;
  const t=(x-points[i-2])/(points[i]-points[i-2]);
  return points[i-1]+t*(points[i+1]-points[i-1]);
}

// Alternating pairs of plate coordinates and source coordinates. Each cut
// has its own hairline, temple, ear notch and nape in each of five views.
const cuts=[
  [
    [[203,46,209,64,213,80,238,171,263,259,267,277,273,295],[18,35,34,136,51,196,68,251]],
    [[213,358,216,370,224,403,258,515,264,540,268,559,279,594,291,626],[18,38,32,137,47,181,59,214,69,252]],
    [[207.5,673,224,740,231,762,237,786,251,826,260,850,293,951],[18,39,35,136,49,188,60,212,69,248,95,286]],
    [[204,1009,213,1030,218,1052,225,1075,231,1098,280,1269],[18,34,62,206,73,239,96,287]],
    [[206,1334,219,1373,240,1456,261,1538,274,1577],[18,36,66,201,97,288]]
  ],[
    [[201,43,208,74,213,91,238,172,262,259,267,274,275,301],[5,349,32,451,51,512,69,567]],
    [[211,352,215,362,222,381,257,499,263,527,268,547,280,585,296,620],[5,350,31,446,50,503,59,532,69,561,94,596]],
    [[204,670,224,730,231,756,237,791,251,830,260,850,298,948],[5,349,34,445,48,500,60,521,69,559,95,607]],
    [[202,1010,213,1032,218,1053,225,1077,231,1098,284,1267],[5,348,62,523,73,559,97,606]],
    [[204,1329,220,1378,240,1456,260,1534,276,1582],[5,348,68,529,97,606]]
  ],[
    [[198,37,207,78,213,93,238,171,263,260,269,277,278,308],[4,658,36,777,52,818,69,890]],
    [[209,345,215,375,221,391,258,516,264,538,268,556,280,593,298,631],[4,661,35,772,49,820,59,846,69,883,94,924]],
    [[202,662,223,725,231,749,237,780,251,820,260,842,300,958],[4,660,35,772,50,818,60,830,69,874,95,919]],
    [[199,996,213,1037,218,1062,225,1088,231,1113,286,1270],[4,663,62,827,73,868,98,917]],
    [[201,1320,220,1385,240,1456,260,1523,279,1588],[4,660,69,838,98,926]]
  ]
];
// Reference rows run through the moustache, lip opening and chin.
// Stubble follows the skin while a trimmed beard extends below the jaw.
const whiskers=[
  [[208,78,213,112,224,160,238,273,252,385,263,432,268,466],[67,133,79,202,85.6,256,92,301,110,445]],
  [[214,562,218,585,226,653,239,782,261,925,269,976],[67,105,79,202,85.4,255,92,300,110,445]],
  [[195,1087,199,1120,208,1210,230,1410,238,1464],[67,106,79,208,86,269,92,312,110,445]],
  [[201,1255,207,1376,215,1464],[69,107,84,232,111,425]]
];
const frames=[
  [
    [[209,18,223,125,235,225,241,282,253,377,267,488],[53.4,139,61,202,68.6,267]],
    [[212,528,218,583,225,638,230,674,241,751,254,831,280,963],[53.2,139,60,194,68,266]],
    [[200,1073,205,1105,253,1391],[52,130,61,194,69,269]],
    [[201,1073,204,1105,217,1380],[53,130,61,194,68,269]]
  ],[
    [[206,23,223,140,238,256,253,370,270,488],[52,441,61,520,70.6,596]],
    [[209,529,217,584,225,635,229,666,241,749,256,836,280,968],[52,437,61,518,70,599]],
    [[198,1073,207.5,1120,253,1393],[51,436,61,520,70,600]],
    [[200,1073,204,1120,217,1380],[52,436,61,520,69,600]]
  ],[
    [[205,15,222,135,238,255,254,371,271,488],[52,773,61,850,70,925]],
    [[209,530,217,573,225,616,230,643,243,742,259,843,280,969],[52,770,61,850,69.5,926]],
    [[198,1062,209,1137,253,1422],[51,767,61,850,70,924]],
    [[200,1062,205,1137,217,1390],[52,767,61,850,69,924]]
  ]
];

// Bake all coordinates at triple resolution. Alpha stays independent of
// the neutral hair luminance so the same strands can be dyed in the app.
const S=3,width=550*S,height=514*S;
const atlas=Buffer.alloc(width*height*4);
async function pack(name,w,h,regions,left,top,tw,th,start) {
  const {data,info}=await sharp(path.join(process.argv[2],name+'.png')).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  if(info.width!==w || info.height!==h)throw Error('Unexpected '+name+' layout');
  const hair=name==='hair',beard=name==='beard';
  for(let row=0;row<regions.length;row++)for(const [v,[xs,ys]] of regions[row].entries()) {
    const stubble=beard && row===1;
    const clear=!hair && !beard && row===0;
    for(let i=0;i<tw*S;i++) {
      const x=left+(i+.5)/S,l=xs[0],r=xs.at(-2);
      if(x<l-1.2 || x>r+1.2)continue;
      const u=curve(x,xs);
      for(let j=0;j<th*S;j++) {
        const y=top+(j+.5)/S;
        let py=y,opacity=1,sx=u;
        if(hair) {
          if(y<ys[0]-1.5 || y>ys.at(-2)+1.5)continue;
          // Round the corners of the back hairline above the neck.
          if(v===4)py-=clamp((y-55)/38)*(2-.026*(x-240)**2);
          if(v===3)py+=clamp((y-60)/34)*.014*(x-256)**2;
          if(v===2 && x>271) {
            py+=clamp((y-66)/28)*.027*(x-271)**2;
            opacity*=clamp((282-x-.58*(y-84))/3+.7*clamp((80-y)/10));
          }
          if(v===2 && x<225)py-=2.2*clamp((y-18)/13)*clamp((225-x)/9);
          if(py>ys.at(-2)+1.5)continue;
        } else if(beard) {
          if(y<64 || y>113)continue;
          if(v===3)opacity*=clamp((x-201)/3)*clamp((215-x-.09*Math.max(y-74,0))/2);
          if(stubble) {
            py+=1.8*clamp((y-91)/15);
            opacity*=.42+.42*clamp((y-84)/11);
          }
          if(v===1 && x<220)opacity*=clamp((x-215-(y-79)*.115)/1.2);
          if(v===2 && x<201 && y>89)opacity*=clamp((x-196)/2.3);
        } else {
          if(y<50 || y>72 || x>r+.25)continue;
          if(v>=2)sx=curve(x-(y-61)*.155*clamp((l+15-x)/8),xs);
          // Follow the brow and sink the end of the temple behind the ear.
          if(v>0) {
            const t=clamp((x-xs.at(-4))/(r-xs.at(-4)));
            py-=(v===3?5:3.1)*t**1.6;
            opacity*=clamp((r-x)/2);
          }
        }
        let sy=curve(py,ys);
        if(stubble)sy+=curve(sy,[100,495,205,502,255,496,306,501,445,486]);
        const p=4*(Math.round(sx)+w*Math.round(sy));
        let alpha=clamp((data[p+3]-14)/241),red=data[p],green=data[p+1],blue=data[p+2];
        if(hair || beard) {
          if(stubble) {
            // Fixed fine stubble remains stable across colour changes.
            const grain=(Math.imul(Math.floor(x*1.72),67867967)^Math.imul(Math.floor(y*1.47),91815541))>>>0;
            const variation=(Math.imul(grain^(grain>>>14),2654435761)>>>0)/4294967296;
            alpha=clamp(alpha**.76*(.32+variation*.99));
          }
          if(beard && !stubble)alpha*=.95;
          let light=green*(stubble?.46:beard?.86:1.04);
          if(hair) {
            if(v===0 && x<224 && x>210 && y>26 && y<44)light*=.79;
            light*=1-.44*clamp((y-48)/48);
            if(row===0)light*=1-.16*clamp((y-36)/22);
            if(y>70)opacity*=1-.45*clamp((y-84)/10);
          }
          red=green=blue=Math.min(255,Math.round(light));
        } else if(clear) {
          // The optical rim is only a few texels wide. Preserve it when
          // minified while letting the eyes show through both lenses.
          let rim=0;
          for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++) {
            const n=p+4*(a*w+b);
            rim=Math.max(rim,data[n+3]/255*clamp((157-data[n+1])/61));
          }
          if(v>=2 && sx<1096 && rim<.3)alpha*=.34;
          if(v===1 && sx>546 && sx<626 && sy>151 && sy<179)alpha*=.23;
          if(rim>.25) {
            red=green=blue=Math.min(108,Math.round(23+green*.27));
            alpha=Math.max(alpha,rim*.92);
          } else if(alpha<.7) {
            red=183;green=209;blue=229;
            alpha=Math.min(.18,alpha*.65);
          }
        } else if(row===2) {
          // Retain blue reflections without a neon cast on the face.
          if(blue>red+20) {green*=.8;blue*=.73;red+=15;}
        }
        if(!(alpha*opacity>.01))continue;
        const k=4*((start*S+row*th*S+j)*width+v*tw*S+i);
        atlas[k]=red;atlas[k+1]=green;atlas[k+2]=blue;atlas[k+3]=Math.round(255*alpha*opacity);
      }
    }
  }
}
(async()=>{
  await pack('hair',1619,971,cuts,194,0,110,104,0);
  await pack('beard',1536,1024,[whiskers,whiskers],190,60,86,56,312);
  await pack('glasses',1536,1024,frames,190,46,92,30,424);
  await sharp(atlas,{raw:{width,height,channels:4}}).webp({quality:93,alphaQuality:98,effort:5}).toFile(output);
})().catch(error=>{console.error(error);process.exitCode=1;});
