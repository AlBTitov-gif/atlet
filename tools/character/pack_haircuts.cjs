// Optional offline build. Only render bundled characters in a clean context.
// A 4-bit coverage grid per cut is enough to compare hair silhouettes.
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const url=new URL(process.argv[2]||'http://127.0.0.1:3000');
  if(!['127.0.0.1','localhost'].includes(url.hostname)) throw new Error('Use localhost');
  const browser=await chromium.launch(process.env.CHROME?{channel:'chrome'}:{});
  try {
    const page=await browser.newPage({serviceWorkers:'block'});
    await page.goto(url.origin+'/css/character.css');
    page.on('console',msg=>{if(msg.type()==='log')console.log(msg.text());});
    const data=await page.evaluate(async()=>{
      history.replaceState(null,'','/');
      const {characterOptions,strandControls}=await import('/js/character.js');
      const {makeAthlete,paintAthlete}=await import('/js/character/scene.js');
      const {sampleHair}=await import('/js/character/hair-match.js');
      const table=[],pixels=[];
      const size=512;
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=size;
      const ctx=canvas.getContext('2d');
      for(const model of ['m','f']) for(const hair of Object.keys(characterOptions.hair)) {
        if(hair==='shaved') continue;
        const can=strandControls(hair);
        const variations=[[50,50,86]];
        if(can.volume) variations.push([92,50,86],[4,50,86]);
        if(can.length && ['bob','shoulder','pixie'].includes(hair)) variations.push([50,10,86],[50,95,86]);
        if(can.reveal) variations.push([50,50,59]);
        for(const [hairVolume,hairLength,hairReveal] of variations) {
          const scene=await makeAthlete({model,hair,hairVolume,hairLength,hairReveal,build:'regular'});
          const t=scene.transform,eye=t.height+(t.joints.eye[1]-t.base)*t.headScale;
          const span=2.56*t.headScale*(model==='m'?14.26:13.9);
          paintAthlete(canvas,scene,{},{
            center:eye-.11*span,span,pivot:3,angle:0,
          });
          if(canvas.dataset.renderer!=='webgl') throw new Error('Use WebGL for reference masks');
          ctx.globalCompositeOperation='destination-over';
          ctx.fillStyle='#c1c5c9';ctx.fillRect(0,0,size,size);
          ctx.globalCompositeOperation='source-over';
          const {mask}=await sampleHair(canvas,{x:256,y:256,side:512,angle:0});
          table.push([model,hair,hairVolume,hairLength,hairReveal]);
          if(hairVolume===50 && hairReveal===86 && hairLength===50) console.log(model,hair,Math.round(mask.reduce((a,b)=>a+b,0)));
          for(let i=0;i<mask.length;i+=2) pixels.push(16*Math.round(mask[i]*15)+Math.round(mask[i+1]*15));
        }
      }
      return {table,pixels};
    });
    const codes=Buffer.from(JSON.stringify(data.table));
    const n=Buffer.alloc(4);n.writeUInt32LE(codes.length);
    const output=Buffer.concat([n,codes,Buffer.from(data.pixels)]);
    await fs.writeFile(path.resolve(__dirname,'../../assets/character/hair-refs.bin'),output);
    console.log('Hair silhouettes:',data.table.length,output.length,'bytes');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
