// Authoring only. Project the six neutral cutouts onto the five unique
// head angles at 3x resolution. Requires sharp, not used by the app.
const sharp=require('sharp');
const path=require('node:path');
const output=path.resolve(__dirname,'../../assets/character/headwear.webp');
const clamp=t=>Math.max(0,Math.min(1,t));
function curve(x,points) {
  let i=1;
  while(i<points.length-1 && points[i][0]<x)i++;
  const [a,u]=points[i-1],[b,v]=points[i];
  return u+(v-u)*(x-a)/(b-a);
}
// Local x to source columns, local y to source rows. Visor slopes
// flatten toward eye level. Never rotate or scale the face itself.
const caps=[
  [[[198,64],[238,293],[278,521]],[[2.6,11],[34,234],[46,372],[52,411]]],
  [[[181,593],[209,700],[253,946],[299.5,1153]],[[2.6,18],[35,235],[44,335],[50.8,413]]],
  [[[171,1199],[201,1350],[248,1570],[300.5,1764]],[[2.6,66],[36,239],[46,329],[51.8,374]]],
  [[[182,18],[201,94],[244,339],[286,562]],[[2.6,469],[41,724],[57,846]]],
  [[[201,634],[240,884],[279,1134]],[[2.6,459],[41,730],[58,859]]]
];
// Crown width, lower edge through the temples, fabric height.
const wraps=[
  [199,277,[52,48.5,46.6,46.2,46.9,48,52],15.7],
  [211,298,[49,46.5,46,48.2,51,54,56],15.6],
  [202.5,300,[47,48,50.7,54,56.6,58,57],15.5],
  [200.5,285,[51,53,56,57.5,58,57.4,56.2],15.6],
  [202,278,[54,56.3,57.6,58,57.7,56.3,54.1],15.8]
];
const W=144,H=64,S=3;
async function pack(){
  const {data,info}=await sharp(process.argv[2]).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  if(info.width!==1774||info.height!==887)throw Error('Unexpected cutout layout');
  const width=W*S*5,height=H*S*2,atlas=Buffer.alloc(width*height*4);
  for(let v=0;v<5;v++)for(const band of [false,true]){
    const [xs,ys]=caps[v],[a,b,hem,depth]=wraps[v];
    const edge=hem.map((y,i)=>[i/(hem.length-1),y]);
    for(let i=0;i<W*S;i++){
      const x=166+(i+.5)/S;
      const left=band?a:xs[0][0],right=band?b:xs.at(-1)[0],u=(x-left)/(right-left);
      if(u<-.005||u>1.005)continue;
      const k=u*2-1;
      const sx=band?1201+556*u:curve(x,xs);
      const round=Math.sqrt(Math.max(0,1-k*k));
      const bottom=curve(u,edge),top=bottom-depth+.35*Math.sin(7*u+v);
      for(let j=0;j<H*S;j++){
        const y=(j+.5)/S;
        if(!band && (y<1||y>61))continue;
        let sy=curve(y,ys);
        if(band){
          const t=(y-top)/(bottom-top);
          if(t<-.08||t>1.08)continue;
          sy=582+63*(1-round)+t*(137-21*(1-round));
        }else if(v===0)sy-=18*k*k*clamp((y-30)/16);
        else if(v===1)sy-=Math.max(0,(x-249)*1.75)*clamp((y-11)/30);
        else if(v===2)sy-=Math.max(0,(x-237)*.94)*clamp((y-15)/31);
        if(!band && sy>ys.at(-1)[1]+5)continue;
        if(sx<1||sx>=info.width-1||sy<1||sy>=info.height-1)continue;
        const id=(Math.floor(sy)*info.width+Math.floor(sx))*4;
        if(!data[id+3])continue;
        const light=.48+.51*round-.075*k;
        const value=(data[id]*.3+data[id+1]*.6+data[id+2]*.1);
        const shade=band?light*(1-.15*clamp((y-bottom+2)/2)):(.83+.24*round-.085*k-.09*clamp((y-25)/27));
        const l=Math.round(Math.min(255,Math.max(0,(value*1.10-16)*shade)));
        const idx=((j+Number(band)*S*H)*width+i+v*S*W)*4;
        atlas[idx]=atlas[idx+1]=atlas[idx+2]=l;
        atlas[idx+3]=data[id+3];
      }
    }
  }
  await sharp(atlas,{raw:{width,height,channels:4}}).webp({quality:95,alphaQuality:100,effort:5}).toFile(output);
}
pack().catch(e=>{console.error(e);process.exitCode=1});
