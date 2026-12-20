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

// Checking pixels alone misses a full-size canvas clipped by a smaller stage.
async function checkFigureFit(locator) {
  const box=await locator.evaluate(canvas=>{
    const rect=canvas.getBoundingClientRect(),stage=canvas.parentElement.getBoundingClientRect();
    const edges=['left','top','right','bottom'];
    return {
      gap: Math.max(...edges.map(k=>Math.abs(rect[k]-stage[k]))),
      fit: getComputedStyle(canvas).objectFit,
      size: [rect.width,rect.height],
    };
  });
  assert.ok(box.size.every(v=>v>0) && box.gap<1,'Figure outside stage '+JSON.stringify(box));
  assert.equal(box.fit,'contain');
}

async function checkOriginal(p,button,saved) {
  const editor=p.locator('[data-original-editor]');
  const draw=async action=>{
    const before=await editor.getAttribute('data-rendered');
    await action();
    await p.waitForFunction(n=>document.querySelector('[data-original-editor]').dataset.rendered!==n,before);
  };
  const change=sel=>draw(()=>button(sel));
  const rotate=k=>change('[data-view="'+k+'"]');
  // The very first view of Progress must already have the same continuous
  // colours as the editor. This profile has no workouts, so the chest is blue.
  await button('[data-tab=progress]');
  const plate=p.locator('.f360-original[aria-busy=false]');
  await plate.waitFor();
  await checkFigureFit(plate);
  const sample=(el,x,y)=>el.evaluate((c,[x,y])=>Array.from(c.getContext('2d').getImageData(x,y,1,1).data),[x,y]);
  const blue=await sample(plate,198,197);
  assert.ok(blue[2]>blue[1] && blue[1]>blue[0]);
  const tap=async(el,x,y)=>{
    const box=await el.boundingBox(),s=Math.min(box.width/480,box.height/800);
    await p.touchscreen.tap(box.x+box.width/2+(x-240)*s,box.y+box.height/2+(y-400)*s);
  };
  await plate.evaluate(c=>c.scrollIntoView({block:'center',behavior:'instant'}));
  const visible=await plate.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return rect.top>=document.querySelector('.top').getBoundingClientRect().bottom &&
      rect.bottom<=document.querySelector('.tabbar').getBoundingClientRect().top;
  });
  assert.ok(visible,'Figure obscured by the header or tabs');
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
  await checkFigureFit(plate);
  const plain=await sample(plate,198,197);
  assert.ok(plain[0]>plain[1] && plain[1]>plain[2]);
  assert.deepEqual(await sample(plate,238,62),face);
  assert.deepEqual(await sample(plate,237,381),clothes);
  await p.locator('.f360 [data-stage]').press('ArrowLeft');
  await p.locator('.f360-original[data-original-view="315"]').waitFor();
  await button('[data-tab=profile]');
  await button('.oc-link');
  await p.locator('[data-original-editor][data-rendered]').waitFor();
  const output=p.locator('[data-figure-out]');
  await checkFigureFit(output);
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
  assert.equal(await editor.locator('[data-bodyshape],[data-size],[data-slider],[data-mass-mode],[data-use-me]').count(),0);
  await change('[data-mode-view=map]');
  await change('[data-sample="0"]');
  assert.deepEqual(await sample(output,198,197),blue);
  const panel=key=>change('[data-look-tab='+key+']');
  await panel('face');
  await change('[data-tone=skin][data-shade=deep]');
  assert.ok((await sample(output,198,197))[0]<plain[0]);
  await change('[data-mode-view=map]');
  assert.deepEqual(await sample(output,198,197),blue);
  await change('[data-reset]');
  await change('[data-mode-view=body]');
  assert.deepEqual(await sample(output,198,197),plain);
  // Styling the head must leave every pixel below it unchanged.
  const sampleBody=()=>output.evaluate(canvas=>{
    const d=canvas.getContext('2d').getImageData(0,116,480,684).data;
    if(!window.plainBody) window.plainBody=d;
    return window.plainBody.every((v,i)=>v===d[i]);
  });
  assert.ok(await sampleBody());
  // A cut must not leak into the cheek in either side view. Preserve
  // the mouth under both beards and the eyes behind optical glass.
  const profileCheeks=[];
  for(const [angle,x] of [[2,210],[6,269]]) {
    await rotate(angle);
    profileCheeks.push(await sample(output,x,91));
  }
  await rotate(0);
  const lip=await sample(output,238,88),eye=await sample(output,224,59);
  await panel('hair');
  const crowns=new Set();
  for(const style of ['crew','curls','waves']) {
    await change('[data-option='+style+']');
    crowns.add((await sample(output,236,21)).join());
    assert.ok(await sampleBody());
    for(const [i,angle] of [2,6].entries()) {
      await rotate(angle);
      assert.deepEqual(await sample(output,i?269:210,91),profileCheeks[i]);
    }
    await rotate(0);
  }
  assert.equal(crowns.size,3,'Missing haircut');
  await panel('face');
  await change('[data-option=stubble]');
  const stubble=await sample(output,253,97);
  assert.deepEqual(await sample(output,238,88),lip);
  await change('[data-option=trim]');
  assert.deepEqual(await sample(output,238,88),lip);
  assert.notDeepEqual(await sample(output,253,97),stubble);
  await panel('extras');
  await change('[data-option=clear]');
  const clear=await sample(output,224,59);
  assert.ok(clear.slice(0,3).every((v,i)=>Math.abs(v-eye[i])<32),'Opaque clear lens');
  await change('[data-option=sport]');
  const sport=await sample(output,224,59);
  assert.ok(sport[2]>sport[0]+45,'No blue reflection');
  await change('[data-choice=glasses][data-option=source]');
  assert.deepEqual(await sample(output,224,59),eye);
  assert.ok(await sampleBody());
  const jaw=()=>output.evaluate(c=>Array.from(c.getContext('2d').getImageData(205,78,67,36).data));
  const beard=await jaw();
  await panel('extras');
  await change('[data-option=cap]');
  assert.deepEqual(await jaw(),beard,'Putting on a cap changed the beard');
  await change('[data-reset]');
  await panel('hair');
  await change('[data-option=curls]');
  await change('[data-tone=hair][data-shade=chestnut]');
  await panel('face');
  await change('[data-option=trim]');
  await panel('extras');
  // A band must not replace the hair above it. Check the folded
  // material follows the head, including both mirrored profiles.
  await change('[data-option=band]');
  await change('[data-tone=fabric][data-shade=ruby]');
  for(let i=0;i<8;i++) {
    await rotate(i);
    const [r,g]=await sample(output,[238,246,225,230,240,249,254,233][i],[38,39,42,46,49,46,42,39][i]);
    assert.ok(r>1.5*g,'Headband missing at '+i*45);
  }
  await rotate(0);
  assert.ok(await sampleBody());
  await change('[data-tone=fabric][data-shade=source]');
  await change('[data-option=sun]');
  await change('[data-option=cap]');
  await change('[data-tone=fabric][data-shade=ruby]');
  assert.ok(await sampleBody());
  const red=await sample(output,228,30);
  assert.ok(red[0]>red[1]*1.5);
  for(const [angle,x] of [[2,190],[6,289]]) {
    await rotate(angle);
    const [r,g]=await sample(output,x,45);
    assert.ok(r>1.5*g,'Missing visor at '+angle*45);
  }
  await rotate(0);
  await change('[data-undo-fit]');
  assert.notDeepEqual(await sample(output,228,30),red);
  await change('[data-redo-fit]');
  assert.deepEqual(await sample(output,228,30),red);
  await panel('hair');
  await change('[data-uncover]');
  assert.equal(await editor.locator('[data-option=curls]').getAttribute('aria-pressed'),'true');
  await change('[data-undo-fit]');
  assert.deepEqual(await sample(output,228,30),red);
  const allowUpdate=()=>p.evaluate(()=>window.dispatchEvent(new Event('atlet-before-update',{cancelable:true})));
  assert.equal(await allowUpdate(),false);
  await p.locator('#original-male-editor .sheet__mask').dispatchEvent('click');
  assert.equal(await editor.isVisible(),true);
  assert.equal((await saved()).settings.originalMale,undefined);
  await button('[data-expand]');
  await p.locator('.oc-inspect[open]').waitFor();
  await checkFigureFit(output);
  await rotate(2);
  await change('[data-mode-view=map]');
  await checkFigureFit(output);
  await change('[data-mode-view=face]');
  assert.equal(await editor.locator('.oc-model').getAttribute('data-focus'),'face');
  await change('[data-mode-view=body]');
  await checkFigureFit(output);
  await p.keyboard.press('Escape');
  await p.locator('.oc-layout>.oc-model').waitFor();
  assert.equal(await output.getAttribute('data-original-view'),'90');
  await panel('face');
  await change('[data-tone=skin][data-shade=tan]');
  await panel('kit');
  await change('[data-tone=shorts][data-shade=navy]');
  await button('#original-male-editor [data-apply]');
  await p.locator('#original-male-editor').waitFor({state:'detached'});
  assert.equal(await allowUpdate(),true);
  const data=await saved();
  assert.deepEqual(data.settings.originalMale,{model:'m',look:{skin:'tan',hair:'chestnut',shorts:'navy',
    style:'curls',glasses:'sun',beard:'trim',hat:'cap',fabric:'ruby'}});
  const avatar=p.locator('canvas.oc-avatar[data-original-view="0"]');
  await avatar.waitFor();
  assert.deepEqual(await sample(avatar,228,30),red);
  assert.deepEqual(data.measurements,fixture.measurements);
  await button('[data-tab=progress]');
  await p.locator('.f360-original[data-original-view="0"]').waitFor();
  assert.deepEqual(await sample(plate,228,30),red);
  assert.equal(await p.locator('.f360-athlete').count(),0);
}

async function checkWomen(p,button,saved) {
  if(new URL(p.url()).protocol==='http:') {
    // All zones, both profile arms, wrists, feet and mirrored hand occlusion.
    const probes=[
      [0,240,201,'chest'],[0,158,174,'shoulders'],[0,152,220,'biceps'],
      [0,118,311,'forearms'],[0,240,288,'core'],[0,197,492,'quads'],
      [0,176,623,'calves'],[0,179,711,'calves'],[4,240,192,'back'],
      [4,207,388,'glutes'],[4,182,505,'hamstrings'],[4,156,217,'triceps'],
      [4,207,411,'glutes'],[4,207,425,'hamstrings'],[4,273,425,'hamstrings'],
      [3,211,409,'glutes'],[3,211,427,'hamstrings'],[5,268,427,'hamstrings'],
      [2,255,301,'forearms'],[2,245,404,null],[6,224,301,'forearms'],
      [6,234,404,null],[0,59,411,null],[0,240,761,null],[0,240,95,null]
    ];
    const picked=await p.evaluate(async points=>{
      const {drawOriginal,originalHit}=await import('./js/character/original-canvas.js');
      const el=document.createElement('canvas'),out=[];
      el.style.cssText='position:fixed;left:0;top:0;width:480px;height:800px;max-width:none;visibility:hidden';
      document.body.append(el);
      for(const [i,x,y] of points) {
        await drawOriginal(el,{model:'f'},i);
        const hit=await originalHit(el,x+.1,y+.1);
        out.push(hit?.muscle||null);
      }
      el.remove();
      return out;
    },probes);
    assert.deepEqual(picked,probes.map(row=>row[3]));
    // Inspect the bend on both sides. A temple should reach the ear
    // ridge but leave the visible ear below it untouched.
    const misplaced=await p.evaluate(async()=>{
      const {womanView}=await import('./js/character/women.js');
      const failures=[];
      for(const [angle,x,y] of [[1,265,62],[2,244,61],[3,204,64]]) {
        for(const i of [angle,8-angle]) {
          const read=async glasses=>{
            const c=await womanView(i,{glasses},null,true);
            const left=i>4?320-x:x-160;
            const ctx=c.getContext('2d');
            return [y-3,y+5].map(top=>Array.from(ctx.getImageData(4*left-4,4*top,8,24).data));
          };
          const base=await read();
          for(const name of ['oval','catEye','butterfly']){
            const current=await read(name);
            const diffs=current.map((a,j)=>a.reduce((sum,v,k)=>sum+Math.abs(v-base[j][k]),0));
            if(diffs[0]<150||diffs[1]>20)failures.push({i,name,diffs});
          }
        }
      }
      return failures;
    });
    assert.deepEqual(misplaced,[]);
  }
  const prior=await saved();
  const editor=p.locator('#original-female-editor [data-original-editor]');
  const frame=editor.locator('[data-figure-out]');
  const choose=async selector=>{
    const before=await editor.getAttribute('data-rendered');
    await button(selector);
    await p.waitForFunction(n=>document.querySelector('[data-original-editor]')?.dataset.rendered!==n,before);
  };
  const px=(el,x,y)=>el.evaluate((c,[x,y])=>Array.from(c.getContext('2d').getImageData(x,y,1,1).data),[x,y]);
  const open=async()=>{
    await button('[data-tab=profile]');
    await button('.character-link[data-action=original-female]');
    await editor.locator('[data-figure-out][aria-busy=false]').waitFor();
    await checkFigureFit(frame);
  };
  await open();
  assert.equal(await editor.locator('[data-choice=beard]').count(),0);
  await choose('[data-option=pixie]');
  await button('#original-female-editor .sheet__close');
  await editor.waitFor({state:'detached'});
  assert.equal((await saved()).settings.originalFemale,undefined);
  await open();
  const arm=await px(frame,146,209);
  await choose('[data-option=pony]');
  await choose('[data-tone=hair][data-shade=chestnut]');
  await choose('[data-look-tab=face]');
  await choose('[data-tone=lips][data-shade=rose]');
  await choose('[data-tone=skin][data-shade=tan]');
  assert.notDeepEqual(await px(frame,146,209),arm);
  await choose('[data-look-tab=kit]');
  assert.equal(await editor.locator('[data-row=shorts]').getAttribute('aria-label'),'Цвет танга');
  const bottom=await px(frame,240,375),thigh=await px(frame,198,394);
  await choose('[data-tone=top][data-shade=mint]');
  const shirt=await px(frame,240,226);
  assert.ok(shirt[1]>shirt[0]);
  assert.deepEqual(await px(frame,240,375),bottom);
  await choose('[data-tone=shorts][data-shade=plum]');
  assert.deepEqual(await px(frame,240,226),shirt);
  assert.notDeepEqual(await px(frame,240,375),bottom);
  assert.deepEqual(await px(frame,198,394),thigh);
  await choose('[data-look-tab=extras]');
  assert.equal(await editor.locator('[data-row=hat],[data-row=fabric],[data-uncover]').count(),0);
  assert.equal(await editor.locator('[data-mode-view=face]').getAttribute('aria-pressed'),'true');
  const area=(x,y,w,h)=>frame.evaluate((c,a)=>{
    const data=c.getContext('2d').getImageData(...a).data;
    return Array.from(data).reduce((sum,v)=>sum+v,0);
  },[x,y,w,h]);
  const checkPiece=async(selector,rect)=>{
    const before=await area(...rect);
    await choose(selector);
    assert.notEqual(await area(...rect),before,selector);
  };
  await checkPiece('[data-option=catEye]',[196,213,250,104]);
  await checkPiece('[data-option=hoops]',[184,316,34,72]);
  await checkPiece('[data-option=heart]',[300,570,40,52]);
  await choose('[data-mode-view=body]');
  const head=await px(frame,240,65);
  await choose('[data-mode-view=map]');
  await choose('[data-sample="100"]');
  const red=await px(frame,240,226);
  assert.ok(red[0]>2*red[2]);
  assert.deepEqual(await px(frame,240,65),head);
  for(let i=0;i<8;i++) {
    await choose('[data-view="'+i+'"]');
    assert.equal(await frame.getAttribute('data-original-view'),String(i*45));
    await checkFigureFit(frame);
  }
  await button('#original-female-editor [data-apply]');
  await editor.waitFor({state:'detached'});
  await p.reload();
  const after=await saved();
  assert.deepEqual(after.settings.originalFemale,{model:'f',look:{
    style:'pony',hair:'chestnut',skin:'tan',lips:'rose',top:'mint',shorts:'plum',glasses:'catEye',earrings:'hoops',necklace:'heart'
  }});
  assert.equal(after.settings.gender,prior.settings.gender);
  assert.deepEqual(after.settings.originalMale,prior.settings.originalMale);
  assert.deepEqual(after.measurements,prior.measurements);
  await button('[data-tab=progress]');
  const plate=p.locator('.f360-original[aria-busy=false]');
  await plate.waitFor();
  assert.deepEqual(await px(plate,240,65),head);
  await button('[data-goto="4"]');
  await p.locator('.f360-original[data-original-view="180"][aria-busy=false]').waitFor();
  await plate.evaluate(c=>c.scrollIntoView({block:'center',behavior:'instant'}));
  const box=await plate.boundingBox(),s=Math.min(box.width/480,box.height/800);
  await p.touchscreen.tap(box.x+box.width/2-35*s,box.y+box.height/2-13*s);
  const detail=p.locator('.sheet:has(.mprog)');
  await detail.waitFor();
  assert.equal(await detail.locator('.sheet__title').innerText(),'Ягодицы');
  await detail.locator('.mprog__compare summary').click();
  await detail.locator('[data-load-view="0"][data-original-view="180"]').waitFor();
  await detail.locator('.sheet__close').click();
  await detail.waitFor({state:'detached'});
  await button('[data-edit-original]');
  await editor.locator('[data-figure-out][aria-busy=false]').waitFor();
  assert.equal(await editor.locator('[data-option=pony]').getAttribute('aria-pressed'),'true');
  await button('#original-female-editor .sheet__close');
  await editor.waitFor({state:'detached'});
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
    await checkWomen(p,button,saved);
    await open();
    await tab('sizes');
    await button('[data-mark=waist]');
    await p.locator('[data-until]').selectOption('2025-03-03');
    await ready();
    assert.match(await p.locator('[data-earlier-size]').textContent(),/112 см/);
    assert.match(await p.locator('[data-now-size]').textContent(),/81 см/);
    await button('[data-mode=free]');
    await tab('body');
    assert.equal(await p.locator('[data-key=model]').count(),0);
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
    await button('[data-key=build][data-choice=full]');
    await ready();
    const mixed=await halves('mixed','first');
    assert.ok(mixed.change[0]<.1 && mixed.change[1]>.5 && mixed.between>.5);
    await button('[data-turn="1"]');
    await ready();
    assert.ok((await halves(null,'mixed')).change.every(n=>n>.5));
    await button('[data-front]');
    await ready();
    assert.ok((await halves(null,'mixed')).change.every(n=>n<.1));
    await button('[data-undo]');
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
    await button('#character-studio .sheet__close');
    await button('.oc-secondary[data-action=original-male]');
    await p.locator('[data-original-editor][data-rendered]').waitFor();
    await button('#original-male-editor [data-apply]');
    await p.locator('.oc-link').waitFor();
    const switched=await saved();
    assert.deepEqual(switched.settings.character,state.settings.character);
    assert.deepEqual(switched.settings.originalMale,state.settings.originalMale);
    assert.equal(switched.settings.useOriginalMale,true);
    assert.deepEqual(errors,[]);
    console.log('PASS',start.protocol,width+'x'+height,renderer,'male and female views, independent styles, diary, zoom, undo, female comparison, portrait and reload');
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
