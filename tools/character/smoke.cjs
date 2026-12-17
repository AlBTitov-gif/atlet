// Optional browser QA. Run after building, with the preview server on loopback.
// The test uses new contexts, two fictional dates, and the bundled face atlas.
const assert=require('node:assert/strict');
const path=require('node:path');
const {readFileSync}=require('node:fs');
const {pathToFileURL}=require('node:url');
const {chromium,webkit}=require('playwright');

const root=path.resolve(__dirname,'../..');
const local=new URL(process.argv[2]||'http://127.0.0.1:3000/');
assert.ok(local.protocol==='http:' && ['localhost','127.0.0.1'].includes(local.hostname));
assert.ok(!local.username && !local.password && local.pathname==='/' && !local.search && !local.hash);
const standalone=pathToFileURL(path.join(root,'atlet.html'));
const fixture={
  settings:{name:'Тест',gender:'m',height:178,weight:75,onboardingDone:true},
  workouts:[],photos:[],stepsSync:{enabled:false,url:'',token:''},
  measurements:[
    {id:'earlier',date:'2025-03-03',weight:104,waist:112},
    {id:'later',date:'2025-05-01',weight:75,waist:81},
  ],
};

async function checkOriginal(p,button,saved) {
  const editor=p.locator('[data-original-editor]');
  const draw=async action=>{
    const before=await editor.getAttribute('data-rendered');
    await action();
    await p.waitForFunction(n=>document.querySelector('[data-original-editor]').dataset.rendered!==n,before);
  };
  const change=sel=>draw(()=>button(sel));
  const size=key=>p.locator('[data-size='+key+']').inputValue();
  const rotate=k=>change('[data-view="'+k+'"]');
  // The very first view of Progress must already have the same continuous
  // colours as the editor. This profile has no workouts, so the chest is blue.
  await button('[data-tab=progress]');
  const plate=p.locator('.f360-original[aria-busy=false]');
  await plate.waitFor();
  const sample=(el,x,y)=>el.evaluate((c,[x,y])=>Array.from(c.getContext('2d').getImageData(x,y,1,1).data),[x,y]);
  const blue=await sample(plate,198,197);
  assert.ok(blue[2]>blue[1] && blue[1]>blue[0]);
  const tap=async(el,x,y)=>{
    const box=await el.boundingBox(),s=Math.min(box.width/480,box.height/800);
    await p.touchscreen.tap(box.x+box.width/2+(x-240)*s,box.y+box.height/2+(y-400)*s);
  };
  await plate.evaluate(c=>c.scrollIntoView({block:'center',behavior:'instant'}));
  await tap(plate,200,185);
  const detail=p.locator('.sheet:has(.mprog)');
  await detail.waitFor();
  // Wait through the synthetic click following pointerup on a phone.
  await p.waitForTimeout(300);
  assert.equal(await detail.locator('.sheet__title').innerText(),'Грудь');
  assert.match(await detail.locator('.mprog__delta').innerText(),/Всего тренировок/);
  await detail.locator('.mprog__compare summary').click();
  await detail.locator('.mprog__compare[aria-busy=false]').waitFor();
  assert.equal(await detail.locator('canvas[data-load-view]').count(),2);
  assert.deepEqual(await sample(detail.locator('[data-load-view="1"]'),198,197),blue);
  await detail.locator('.sheet__close').click();
  const face=await sample(plate,238,62);
  const clothes=await sample(plate,237,381);
  await button('.f360 [data-heat]');
  await plate.waitFor();
  const plain=await sample(plate,198,197);
  assert.ok(plain[0]>plain[1] && plain[1]>plain[2]);
  assert.deepEqual(await sample(plate,238,62),face);
  assert.deepEqual(await sample(plate,237,381),clothes);
  await p.locator('.f360 [data-stage]').press('ArrowLeft');
  await p.locator('.f360-original[data-original-view="315"]').waitFor();
  await button('[data-tab=profile]');
  await button('.oc-link');
  await p.locator('[data-original-editor][data-rendered]').waitFor();
  if(new URL(p.url()).protocol==='http:') {
    // Drop one local request only. Never present an old drawing under
    // the new angle. A retry should keep the rest of the draft intact.
    await p.route('**/assets/anatomy/135-body.webp',r=>r.abort(),{times:1});
    await button('[data-view="3"]');
    await editor.locator('.oc-recovery').waitFor();
    assert.equal(await editor.locator('[data-figure-out]').isVisible(),false);
    await change('[data-retry]');
    assert.equal(await editor.locator('[data-figure-out]').isVisible(),true);
    assert.equal(await editor.locator('[data-figure-out]').getAttribute('data-original-view'),'135');
  }
  for(let k=0;k<8;k++) {
    await rotate(k);
    const file=String(45*k).padStart(3,'0')+'-body.webp';
    const data=readFileSync(path.join(root,'assets/anatomy',file),'base64');
    const exact=await p.locator('[data-figure-out]').evaluate(async (canvas,src)=>{
      const image=new Image();
      image.src='data:image/webp;base64,'+src;
      await image.decode();
      const c=document.createElement('canvas');
      c.width=image.naturalWidth;c.height=image.naturalHeight;
      c.getContext('2d',{willReadFrequently:true}).drawImage(image,0,0);
      const read=el=>el.getContext('2d').getImageData(0,0,c.width,c.height).data;
      const a=read(canvas),b=read(c);
      let count=0,max=0;
      for(let i=0;i<a.length;i++) if(a[i]!==b[i]) {
        count++;max=Math.max(max,Math.abs(a[i]-b[i]));
      }
      return {count,max};
    },data);
    assert.deepEqual(exact,{count:0,max:0},'original artwork differs at '+45*k);
  }
  await rotate(0);
  assert.deepEqual(await sample(p.locator('[data-figure-out]'),198,197),plain);
  await change('[data-sample="0"]');
  assert.deepEqual(await sample(p.locator('[data-figure-out]'),198,197),blue);
  const tone=key=>change('[data-tone=skin][data-shade='+key+']');
  await tone('deep');
  assert.deepEqual(await sample(p.locator('[data-figure-out]'),198,197),blue);
  await change('[data-sample=off]');
  const styled=await sample(p.locator('[data-figure-out]'),198,197);
  assert.ok(styled[0]<plain[0]);
  await change('[data-clear-colors]');
  assert.deepEqual(await sample(p.locator('[data-figure-out]'),198,197),plain);
  const prevSize=await size('biceps');
  await tap(p.locator('[data-figure-out]'),143,231);
  await p.locator('[data-slider=biceps]:focus').waitFor();
  assert.equal(await size('biceps'),prevSize);
  await change('[data-mass-mode]');
  await draw(()=>p.locator('[data-slider=weight]').fill('144'));
  assert.equal(await size('waist'),'137.6');
  await change('[data-free-mode]');
  assert.equal(await size('waist'),'82');
  // Compare two templates at a common height and weight. Pinning is
  // temporary and retains the original colours independently of edits.
  await change('[data-keep-size]');
  await change('[data-bodyshape=central]');
  const waist=await size('waist');
  assert.equal(await size('height'),'180');
  assert.equal(await size('weight'),'83');
  assert.ok(Number(waist)>90);
  await change('[data-pair]');
  await change('[data-pin]');
  assert.match(await editor.locator('[data-pin]').innerText(),/Обновить образец/);
  const ownWaist=await size('waist');
  await change('[data-bodyshape=full]');
  const larger=await size('waist');
  assert.notEqual(ownWaist,larger);
  await change('[data-undo-fit]');
  assert.equal(await size('waist'),ownWaist);
  await change('[data-redo-fit]');
  assert.equal(await size('waist'),larger);
  await change('[data-undo-fit]');
  assert.equal(await size('waist'),ownWaist);
  const allowUpdate=()=>p.evaluate(()=>window.dispatchEvent(new Event('atlet-before-update',{cancelable:true})));
  assert.equal(await allowUpdate(),false);
  await p.locator('#original-male-editor .sheet__mask').dispatchEvent('click');
  assert.equal(await editor.isVisible(),true);
  assert.equal((await saved()).settings.originalMale,undefined);
  const reference=p.locator('[data-base]');
  const former=await sample(reference,198,197);
  await change('[data-bodyshape=fit]');
  await tone('deep');
  assert.equal(await size('waist'),'82');
  assert.deepEqual(await sample(reference,198,197),former);
  assert.notDeepEqual(await sample(p.locator('[data-figure-out]'),198,197),former);
  await change('[data-restore]');
  assert.equal(await size('waist'),waist);
  assert.deepEqual(await sample(p.locator('[data-figure-out]'),198,197),former);
  await change('[data-pair]');
  await change('[data-reset]');
  assert.equal(await p.locator('[data-keep-size]').getAttribute('aria-checked'),'false');
  await change('[data-use-me]');
  await change('[data-pair]');
  await draw(()=>p.locator('[data-history]').selectOption('2025-03-03'));
  assert.match(await p.locator('[data-baseline]').textContent(),/104 кг/);
  assert.match(await p.locator('[data-current]').textContent(),/75 кг/);
  await change('[data-differences]');
  const row=editor.locator('tr:has([data-to-size=weight])');
  assert.deepEqual(await row.locator('td').allTextContents(),['104','75','−29 кг']);
  await button('[data-to-size=weight]');
  await editor.locator('[data-slider=weight]:focus').waitFor();
  assert.equal(await size('weight'),'75');
  await change('[data-differences]');
  await button('[data-expand]');
  await button('[data-part=torso]');
  await draw(()=>p.locator('[data-light]').selectOption('75'));
  await button('[data-part=legs]');
  await rotate(2);
  await p.keyboard.press('Escape');
  await p.locator('.oc-layout>.oc-model').waitFor();
  assert.equal(await p.locator('[data-figure-out]').getAttribute('data-original-view'),'90');
  await tone('tan');
  await change('[data-tone=hair][data-shade=chestnut]');
  await change('[data-tone=shorts][data-shade=navy]');
  await button('#original-male-editor [data-apply]');
  await p.locator('#original-male-editor').waitFor({state:'detached'});
  assert.equal(await allowUpdate(),true);
  const data=await saved();
  assert.equal(data.settings.originalMale.source,'profile');
  assert.ok(!('reference' in data.settings.originalMale));
  assert.equal(data.settings.originalMale.keepSize,undefined);
  assert.deepEqual(data.settings.originalMale.look,{skin:'tan',hair:'chestnut',shorts:'navy'});
  const avatar=p.locator('canvas.oc-avatar[data-original-view="0"]');
  await avatar.waitFor();
  const head=await sample(avatar,239,45);
  assert.deepEqual(data.measurements,fixture.measurements);
  await button('[data-tab=progress]');
  await p.locator('.f360-original[data-original-view="0"]').waitFor();
  assert.deepEqual(await sample(plate,239,45),head);
  assert.equal(await p.locator('.f360-athlete').count(),0);
}

async function run(browser,start,width,height) {
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width,height},hasTouch:true,isMobile:width<540});
  try {
    const errors=[];
    await context.route('**/*',route=>{
      const request=route.request(),url=new URL(request.url());
      const expected=start===local?url.origin===local.origin:url.href===standalone.href;
      if(expected && request.method()==='GET' || ['blob:','data:'].includes(url.protocol)) return route.continue();
      errors.push('Unexpected request: '+request.method()+' '+url.protocol);
      return route.abort();
    });
    await context.addInitScript(data=>{
      if(!localStorage.getItem('atlet.state.v1')) localStorage.setItem('atlet.state.v1',JSON.stringify(data));
    },fixture);
    const p=await context.newPage();
    p.setDefaultTimeout(20000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('response',r=>{if(r.status()>=400) errors.push(r.status()+' '+r.url());});
    const button=s=>p.locator(s).first().click();
    const ready=(id='data-figure-preview')=>p.locator('['+id+'][data-ready=true][aria-busy=false]').waitFor();
    const tab=async key=>{await button('.character-tabs [data-character-tab='+key+']');await ready();};
    const open=async()=>{await button('[data-tab=profile]');await button('.character-link[data-action=character]');await ready();};
    const save=async()=>{await button('[data-save-character]');await p.locator('#character-studio').waitFor({state:'detached'});};
    const saved=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('atlet.state.v1')));
    await p.goto(start.href);
    await checkOriginal(p,button,saved);
    await open();
    await tab('sizes');
    await button('[data-mark=waist]');
    await p.locator('[data-until]').selectOption('2025-03-03');
    await ready();
    assert.match(await p.locator('[data-earlier-size]').textContent(),/112 см/);
    assert.match(await p.locator('[data-now-size]').textContent(),/81 см/);
    await button('[data-mode=free]');
    await tab('body');
    await button('[data-key=model][data-choice=f]');
    await button('[data-compare-free]');
    await ready();
    const left=p.locator('[data-earlier-size]'),right=p.locator('[data-now-size]');
    const before=await left.textContent();
    assert.equal(await right.textContent(),before);
    // Neighbouring pixels can differ by one level from GPU dithering.
    // Compare mean absolute RGBA errors instead of requiring a bitwise hash.
    const halves=(save,reference)=>p.locator('[data-figure-preview]').evaluate((canvas,[store,ref])=>{
      const w=Math.floor(canvas.width/2),h=canvas.height,ctx=canvas.getContext('2d');
      const pixels=[0,w].map(x=>ctx.getImageData(x,0,w,h).data);
      const difference=(a,b)=>{
        let sum=0;
        for(let i=0;i<a.length;i++) sum+=Math.abs(a[i]-b[i]);
        return sum/a.length;
      };
      const frames=window.studioTestFrames??={};
      if(store) frames[store]=pixels;
      return {between:difference(...pixels),change:ref?pixels.map((a,i)=>difference(a,frames[ref][i])):[]};
    },[save,reference]);
    assert.ok((await halves('first')).between<.1);
    await button('[data-key=model][data-choice=m]');
    await ready();
    const mixed=await halves('mixed','first');
    assert.ok(mixed.change[0]<.1 && mixed.change[1]>.5 && mixed.between>.5);
    await button('[data-turn="1"]');
    await ready();
    assert.ok((await halves(null,'mixed')).change.every(n=>n>.5));
    await button('[data-front]');
    await ready();
    assert.ok((await halves(null,'mixed')).change.every(n=>n<.1));
    await button('[data-key=model][data-choice=f]');
    await ready();
    assert.ok((await halves(null,'first')).change.every(n=>n<.1));
    await p.locator('[data-reshape]').fill('92');
    await ready();
    const adjusted=await halves(null,'first');
    assert.ok(adjusted.change[0]<.1 && adjusted.change[1]>.5);
    assert.equal(await left.textContent(),before);
    assert.match(await right.textContent(),/92 кг/);
    await button('[data-compare-free]');
    await ready();
    assert.equal(await p.locator('[data-figure-info]').textContent(),before);
    await button('[data-undo]');
    await tab('sizes');
    const waist=p.locator('[data-size=waist]');
    await waist.focus();
    await ready();
    const estimate=p.locator('[data-dimension=waist] [data-estimate]');
    assert.ok(await estimate.isVisible());
    const n=Number(await waist.inputValue());
    await p.locator('[data-grip]').press('PageUp');
    await ready();
    assert.equal(Number(await waist.inputValue()),n+1);
    assert.ok(!await estimate.isVisible());
    await tab('photo');
    await p.locator('[data-local-photo]').setInputFiles(path.join(root,'assets/character/look-1.webp'));
    await ready('data-result');
    await button('[data-apply]');
    await ready();
    const renderer=await p.locator('[data-figure-preview]').getAttribute('data-renderer');
    assert.ok(['webgl','canvas'].includes(renderer));
    // Use this fictional head as the profile photo. The editor must place
    // all seven landmarks before the first pointer or keyboard correction.
    await button('[data-face-angle="90"]');
    await ready();
    const png=await p.locator('[data-figure-preview]').evaluate(source=>{
      const c=document.createElement('canvas');
      c.width=source.width;c.height=source.height;
      const ctx=c.getContext('2d');
      ctx.fillStyle='#283244';ctx.fillRect(0,0,c.width,c.height);
      ctx.drawImage(source,0,0);
      return c.toDataURL().split(',')[1];
    });
    await p.locator('[data-local-side]').setInputFiles({name:'profile.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await p.locator('[data-side-image]').waitFor();
    assert.match(await p.locator('[data-side-note]').textContent(),/7 точек/);
    const restore=p.locator('[data-side-auto]');
    assert.ok(await restore.isDisabled());
    await button('[data-side-next]');
    await ready('data-side-model');
    await button('[data-side-edit]');
    await p.locator('[data-side-focus] select').selectOption('1');
    await p.locator('[data-side-image]').press('ArrowRight');
    assert.ok(await restore.isEnabled());
    await button('[data-side-back]');
    assert.ok(await restore.isDisabled());
    await button('[data-side-next]');
    await ready('data-side-model');
    await button('[data-side-next]');
    await ready();
    await save();
    const state=await saved();
    assert.equal(state.settings.character.source,'free');
    assert.equal(state.settings.character.model,'f');
    assert.equal(state.settings.character.dimensions.weight,92);
    assert.equal(state.settings.character.dimensions.waist,n+1);
    assert.ok(!state.settings.character.estimated.includes('waist'));
    assert.deepEqual(state.measurements,fixture.measurements);
    assert.equal(state.portrait,null);
    assert.deepEqual(Object.keys(state.freePortrait),['id']);
    assert.equal(state.settings.gender,'m');
    await p.reload();
    await open();
    await tab('photo');
    await p.locator('.look-portrait img').waitFor();
    await p.locator('[data-clear-side]').waitFor();
    await button('[data-mode=profile]');
    await ready();
    assert.equal(await p.locator('.look-portrait img').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS',start.protocol,width+'x'+height,renderer,'eight exact male views, height and weight, diary, zoom, comparison, undo, portrait and reload');
  } finally {await context.close();}
}

(async()=>{
  const engine=process.env.WEBKIT?webkit:chromium;
  const browser=await engine.launch(engine===webkit?{}:{
    channel:process.env.CHROME?'chrome':undefined,
    args:process.env.SOFT?['--disable-webgl']:[],
  });
  try {
    await run(browser,local,390,844);
    await run(browser,standalone,320,568);
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
