// Optional offline catalogue generator. Run against the local preview server.
// Only the bundled fictional faces and size presets are used.
const { chromium }=require('playwright');
const path=require('node:path');
const fs=require('node:fs/promises');

(async()=>{
  const base=process.argv[2]||'http://127.0.0.1:3000';
  if(!['127.0.0.1','localhost'].includes(new URL(base).hostname)) throw new Error('Use localhost');
  const browser=await chromium.launch(process.env.CHROME?{channel:'chrome'}:{});
  try {
    const page=await browser.newPage({serviceWorkers:'block'});
    await page.goto(base+'/css/character.css');
    await page.evaluate(()=>history.replaceState(null,'','/'));
    for(const model of ['m','f']) {
      const data=await page.evaluate(async model=>{
        const { makeAthlete,paintAthlete }=await import('/js/character/scene.js');
        const { characterOptions,characterAtlas,faceStyle }=await import('/js/character.js');
        const {offsets,rows}=characterAtlas();
        const cell=156;
        const atlas=document.createElement('canvas'),canvas=document.createElement('canvas');
        atlas.width=cell*5;
        atlas.height=cell*rows;
        const ctx=atlas.getContext('2d');
        canvas.width=canvas.height=cell*2;
        ctx.imageSmoothingQuality='high';
        for(const [key,offset] of Object.entries(offsets)) {
          const values=Object.keys(characterOptions[key]);
          for(const [i,name] of values.entries()) {
            const style=faceStyle(model,key==='faceType'?name:'standard');
            const person=await makeAthlete({model,[key]:name,skin:style?.tone,hairColor:style?.hairColor});
            const portrait=key==='faceType'||key==='hair';
            const view={angle:key==='hair'?30:key==='bottoms'?-18:name==='central'?55:0,zoom:portrait?'face':'body'};
            if(!paintAthlete(canvas,person,view)) throw new Error('3D preview unavailable');
            const [x,y,w]=({build:[.24,.08,.52],kit:[.28,.12,.44],bottoms:[.21,.42,.58]})[key]||[0,0,1];
            const index=i+offset;
            ctx.drawImage(canvas,x*canvas.width,y*canvas.width,w*canvas.width,w*canvas.width,
                          index%5*cell,Math.floor(index/5)*cell,cell,cell);
          }
        }
        return atlas.toDataURL('image/webp',.9).split(',')[1];
      },model);
      const filename='catalog-'+model+'.webp';
      await fs.writeFile(path.resolve(__dirname,'../../assets/character',filename),Buffer.from(data,'base64'));
      console.log(filename,Math.round(data.length*3/4096),'KiB');
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
