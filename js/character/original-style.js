import { originalTones,originalFabric } from './original-look.js';

// The plates are mirrored past the back view. All coordinates refer to
// the unscaled artwork. Draw only the top 116 rows, at triple resolution
// for the fine rims, seams and hair. A fixed seed keeps texture stable.
const detailLayers=new Map();
export function drawHeadwear(ctx,frame,look) {
  // Clothing and muscle colours never affect the hair or face.
  const key=JSON.stringify([frame,look.style,look.hair,look.skin,look.beard,look.glasses,look.hat,look.fabric]);
  let layer=detailLayers.get(key);
  if(!layer) {
    layer=headLayer(ctx.canvas,frame,look);
    if(detailLayers.size>=24) detailLayers.delete(detailLayers.keys().next().value);
  }
  detailLayers.set(key,layer);
  ctx.save();
  if(frame>4) {ctx.translate(480,0);ctx.scale(-1,1);}
  ctx.drawImage(layer,166,0);
  ctx.restore();
}

function headLayer(plate,frame,look) {
  const tile=document.createElement('canvas');
  tile.width=144*3;tile.height=116*3;
  const g=tile.getContext('2d',{willReadFrequently:true});
  const view=Math.min(frame,8-frame);
  g.setTransform(3,0,0,3,-166*3,0);
  g.lineCap='round';g.lineJoin='round';
  let seed=2137+view;
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const tone=hex=>{
    const rgb=hex.slice(1).match(/../g).map(h=>parseInt(h,16));
    return (k=1,alpha=1,light=0)=>'rgba('+rgb.map(v=>Math.round(v*k+light)).join(',')+','+alpha+')';
  };
  const path=p=>typeof p==='string'?new Path2D(p):p;
  function fill(p,color) {
    g.fillStyle=color;g.fill(path(p),'evenodd');
  }
  function line(p,color,width) {
    g.strokeStyle=color;g.lineWidth=width;g.stroke(path(p));
  }
  function inside(p,draw) {
    g.save();g.clip(path(p),'evenodd');draw();g.restore();
  }
  function ellipse(x,y,w,h,a=0) {
    const p=new Path2D();
    p.ellipse(x,y,w,h,a,0,2*Math.PI);
    return p;
  }
  function gradient(coords,...stops) {
    const ramp=coords.length===4?g.createLinearGradient(...coords):g.createRadialGradient(...coords);
    stops.forEach((color,i)=>ramp.addColorStop(i/(stops.length-1),color));
    return ramp;
  }
  const hair=tone(originalTones.hair[look.hair||'source'][1]);
  const skin=tone(originalTones.skin[look.skin||'source'][1]);
  const fabric=tone(originalFabric[look.fabric||'source'][1]);
  // Batch tiny strokes by shade to avoid thousands of colour changes.
  function grain(count,palette,point) {
    const dots=palette.map(()=>[]);
    for(let i=0;i<count;i++) {
      const [x,y,w,h,angle,shade]=point();
      dots[shade].push(x-w,y-h,w*2,h*2,angle);
    }
    dots.forEach((batch,i)=>{
      g.fillStyle=palette[i];
      for(let j=0;j<batch.length;j+=5) {
        const x=batch[j],y=batch[j+1],w=batch[j+2],h=batch[j+3],a=batch[j+4];
        const dx=.18*h*Math.sin(a);
        g.fillRect(x+dx,y,w,h*.51);
        g.fillRect(x-dx,y+h*.49,w,h*.51);
      }
    });
  }
  const tools={plate,grain,mirror:frame>4,g,view,hair,skin,fabric,fill,line,inside,ellipse,gradient,random};
  if(look.style) styleHair(tools,look.style,look.hat);
  seed=541+view;
  if(look.beard && view<4) styleBeard(tools,look.beard==='trim');
  if(look.glasses && view<4) styleGlasses(tools,look.glasses);
  seed=47+view;
  if(look.hat==='cap') styleCap(tools);
  if(look.hat==='band') styleBand(tools,look.style);
  const layer=document.createElement('canvas');
  layer.width=144;layer.height=116;
  const out=layer.getContext('2d');
  out.imageSmoothingQuality='high';
  out.drawImage(tile,0,0,144,116);
  return layer;
}

// The forehead and ears are explicit boundaries. A short cut clears
// just the old crown, leaving the original face and neck in place.
const hairProfiles=[
  ['M203 61 C202 30 210 16 238 16 C264 16 274 32 272 61',
   'Q268 62 267 69 L265 68 L262 42 Q260 31 249 32 Q239 34 226 32 Q215 32 213 43 L210 68 L208 68 Q207 60 203 61Z',
   'M194 61H203L211 36L225 28L254 28L264 38L273 61H281V4H194Z',238,203,273,58],
  ['M215 40 C216 13 264 5 284 30 Q303 52 280 85',
   'L276 93 L277 82 Q292 66 282 59 Q274 56 268 69 L264 69 L262 54 L257 48 L258 38 Q255 28 239 31 Q223 31 216 40Z',
   'M207 40H215L227 28L264 26L288 58L288 73L276 95H302V4H207Z',253,215,292,64],
  ['M208 36 C214 12 252 11 270 21 C295 33 299 66 273 92',
   'L271 96 L263 93 Q261 87 261 72 Q258 55 247 61 L237 69 L232 68 L230 55 Q222 51 224 43 Q226 31 208 36Z',
   'M198 36H209L246 23L267 44L273 99H305V3H198Z',250,207,295,72],
  ['M205 55 C203 30 214 16 239 16 C278 16 289 52 267 93',
   'L264 99 Q234 97 229 80 Q216 49 215 73 L211 73 L209 61Z',
   'M194 51L205 51L224 26L260 37L267 99H292V4H194Z',242,204,280,78],
  ['M207 62 C204 28 219 16 240 16 C263 16 276 33 273 62',
   'Q270 92 258 95 L240 99 L222 95 Q210 92 207 62Z',
   'M196 62H208L223 33H255L273 62H283V4H196Z',240,207,273,84]
];

function styleHair({plate,grain,mirror,g,view:v,hair,skin,fill,line,inside,ellipse,gradient,random},cut,hat) {
  const [crown,edge,clear,x,left,right,fade]=hairProfiles[v];
  const crew=cut==='crew';
  const head=crown+edge;
  fill(clear,'#0a0c10');
  const wash=gradient([x-7,19,1,x,45,55],hair(1.05,1,16),hair(.68,1,4),hair(.53),hair(.27));
  fill(head,wash);
  inside(head,()=>{
    // Soft fade at temples and nape, with isolated short hairs.
    fill(head,gradient([0,fade-33,0,fade+10],skin(1,0),skin(.8,crew?.18:.15),skin(.64,crew?.62:.4)));
    grain(5900,[hair(.45,.24),hair(.53,.13),skin(1,.07)],()=>{
      const a=left-2+(right-left+4)*random(),b=16+random()*84;
      const l=.38+.48*random();
      return [a,b,.20+random()*.24,l,(x-a)*.012,Math.floor(random()*3)];
    });
  });
  line(crown,hair(1,.38,19),.68);
  line(head,hair(.55,.22),.9);
  if(crew || hat==='cap') return;
  if(cut==='curls') {
    // Partly overlapping ringlets, lit along their top arcs.
    const sections=[
      [[202,274,36,6],[207,269,24,7]],
      [[211,292,33,9],[218,280,23,7]],
      [[205,293,36,6],[211,282,22,7]],
      [[202,280,35,10],[207,270,22,8]],
      [[204,276,37,8],[210,270,22,8]]
    ][v];
    for(const [a,b,y,lift] of sections) for(let k=0;k<5;k++) {
      for(let u=a+2;u<b;u+=1.4+random()*2.3) {
        const t=2*(u-a)/(b-a)-1;
        const cy=y+lift*t*t-k*3+random()*4-1.2;
        const rad=1.8+random()*3.2;
        const cx=u+(random()-.5)*4;
        const light=(1.08-.23*Math.abs(t))*(.58+.58*random());
        fill(ellipse(cx,cy,rad,rad*(.71+random()*.47)),gradient([cx-2,cy-3,0,cx,cy,rad],
          hair(light,.78,9),hair(.81*light,.75),hair(.42*light,.6)));
        for(let j=0;j<5;j++) {
          const r=(.22+random())*rad;
          const p=new Path2D(),start=Math.PI*(.15+random()*1.55);
          p.arc(cx+random(),cy,r,start,start+1+random()*2);
          line(p,j%2?hair(1.24*light,.17+random()*.55,31):hair(.31,.5),.41+random()*.49);
        }
      }
    }
    return;
  }
  // Keep the original highlights and direction on top of the faded sides.
  const crest=document.createElement('canvas');
  crest.width=144*3;crest.height=44*3;
  const q=crest.getContext('2d');
  q.scale(3,3);
  const center=(mirror?480-x:x)-166;
  q.translate(center,0);q.scale(.89,1);q.translate(-center,0);
  q.drawImage(plate,166,0,144,44,0,-6,144,51);
  const fadeEdge=q.createLinearGradient(0,19,0,36);
  fadeEdge.addColorStop(0,'#000');
  fadeEdge.addColorStop(.55,'rgba(0,0,0,.8)');
  fadeEdge.addColorStop(1,'transparent');
  q.globalCompositeOperation='destination-in';
  q.fillStyle=fadeEdge;
  q.fillRect(-10,0,164,44);
  const sides=q.createLinearGradient(center-46,0,center+46,0);
  for(const [offset,a] of [[0,0],[.2,1],[.8,1],[1,0]]) sides.addColorStop(offset,'rgba(0,0,0,'+a+')');
  q.fillStyle=sides;q.fillRect(-10,0,164,44);
  if(mirror) {g.save();g.translate(480,0);g.scale(-1,1);}
  g.drawImage(crest,166,0,144,44);
  if(mirror) g.restore();
}

// The opening follows the visible lip contour. The short beard adds
// density at the jaw and philtrum, with softer stubble above the cheek.
const beardProfiles=[
  ['M209 67 Q213 69 215 79 Q217 85 223 85 Q226 84 230 80 Q237 78 246 80 Q250 84 253 85 Q260 84 262 74 L266 67 L265 90 Q265 102 249 108 Q238 113 227 108 Q211 103 211 94Z M225 89 Q237 84 251 89 Q246 94 241 92 L235 92 Q230 94 225 89Z',238,209,266,109],
  ['M215 79 L219 82 Q222 80 227 79 Q232 78 243 84 Q257 85 264 68 L269 68 L267 87 Q266 96 255 101 L233 109 Q218 112 219 99Z M218 88 Q226 85 238 89 Q225 94 219 91Z',227,215,269,109],
  ['M196 79 Q201 80 210 84 Q222 86 233 68 L239 69 L238 86 Q237 99 224 102 L209 109 Q195 112 197 101 L199 96Z M196 87 Q201 86 208 89 Q202 93 197 91Z',203,196,239,108],
  ['M202 82 L211 69 L216 70 L213 88 Q211 100 216 109 L208 112 Q201 110 203 101Z',207,201,215,110]
];
function styleBeard({g,view,hair,grain,fill,line,inside,gradient,random},dense) {
  const [path,center,a,b,y]=beardProfiles[view];
  const amount=dense?.92:.4;
  const shade=gradient([0,69,0,y],hair(.65,amount*.8),hair(.85,amount*(dense?.66:.48)),hair(.85,amount*.91),hair(.38,amount));
  line(path,hair(.71,dense?.17:.09),2.6);
  fill(path,shade);
  inside(path,()=>{
    const intensity=dense?1:.66;
    fill(path,gradient([center,96,0,center,96,25],hair(1.2,.27*intensity,46),hair(1,.02),hair(.35,.25*intensity)));
    grain(dense?3800:1900,[hair(.42,intensity*.26),hair(.58,intensity*.19),hair(1.27,intensity*.26,24)],()=>{
      const x=a+random()*(b-a),h=68+random()*(y-68);
      const angle=Math.max(-1,Math.min(1,(x-center)*.04))*(h<89?-1:1);
      return [x,h,.14+random()*.21,(dense?.83:.41)+random()*.49,angle+random()*.5-.25,Math.floor(random()*2.45)];
    });
  });
  // Reduce density gradually at the cheekbone without softening the mouth.
  g.save();
  g.globalCompositeOperation='destination-out';
  const cheeks=[
    'M211 69 Q213 69 215 79 Q217 85 223 85 M253 85 Q260 84 262 74 L266 68',
    'M241 83 L243 84 Q257 85 264 68',
    'M207 83 L210 84 Q222 86 233 68',
    'M202 81 L212 69'
  ][view];
  line(cheeks,'rgba(0,0,0,.24)',6);
  line(cheeks,'rgba(0,0,0,.36)',3.2);
  line(cheeks,'rgba(0,0,0,.45)',1.55);
  g.restore();
}

// Lenses are fitted to the eyes in each view. Behind the ear only
// the small exposed end of the arm should remain visible.
const eyewearProfiles=[
  {lenses:[[223.3,61,11.45,7.2,.035],[252.7,61,11.45,7.2,-.035]],
    temples:'M212 58L207 58L203 62M264 58L269 58L273 62',bridge:'M234 59Q238 57 242 59'},
  {lenses:[[218.2,60.8,6.55,7.05,.09],[241.1,60.6,11.45,7.45,-.06]],
    temples:'M252 57.8Q262 57 278 60',bridge:'M224 59Q226 57 230 59'},
  {lenses:[[201,61.1,4.6,7.9,-.17]],
    temples:'M205 57.5Q225 57 251 60.5'},
  {lenses:[[200,61.4,2.75,7.45,.11]],
    temples:'M202 58.7L216 62'}
];
function styleGlasses({g,view,inside,fill,line,gradient},kind) {
  const {lenses,temples,bridge}=eyewearProfiles[view];
  const sport=kind==='sport',clear=kind==='clear';
  const metal=clear?'#25272a':sport?'#222935':'#15191e';
  const rim=clear?1.36:sport?1:1.9;
  line(temples,metal,clear?2:3);
  line(temples,sport?'#e75832':'#ffffff45',sport?1.18:.48);
  if(bridge) line(bridge,metal,rim+1);
  for(const [x,y,w,h,angle] of lenses) {
    g.save();g.translate(x,y);g.rotate(angle);g.scale(w/10,h/7);
    const lens=new Path2D(sport?'M-11 -5 Q-10 -7 0 -7 L11 -7 Q12 3 6 5 Q-5 10 -9 3Z':
      'M-10 -5 Q-8 -7 0 -7 Q8 -7 10 -5 L9 3 Q8 7 1 7 Q-7 7 -9 3Z');
    g.save();g.translate(.4,1.55);fill(lens,'#21120d38');g.restore();
    const dye=sport?['#14304a','#2b98c2','#3977a4','#182b49']:
      clear?['#ceeaff36','#a2bbc51a','#c5deea12']:['#10141e','#343e49','#181c24','#13141a'];
    fill(lens,gradient([0,-7,1,7],...dye));
    inside(lens,()=>{
      fill('M-12 -6H4L-9 3Z',clear?'#e1f6ff25':'#cee5ff24');
      line('M-8 -4 Q-4 -5 1 -5','#ecf6ff65',.62);
      if(sport) line('M-10 -2 Q-4 -1 9 -2','#acf5ff75',.64);
    });
    line(lens,metal,rim);
    line('M-10 -5Q-8 -7 0 -7Q8 -7 10 -5','#969fa277',.57);
    g.restore();
  }
}

// Crown, panel stitching, visor and adjustable rear strap. The bill
// passes behind the crown in the rear three-quarter views.
const capProfiles=[
  {x:238,left:197,right:279,
    crown:'M197 53Q191 4 238 4Q285 4 279 53Q239 39 197 53Z',
    seams:'M238 5L238 44M235 5Q207 14 206 47M241 5Q269 14 270 47',
    bill:'M201 48Q237 36 275 48L278 54Q270 56 262 52Q237 46 214 52Q200 58 198 54Z',
    trim:'M200 53Q238 40 276 53',holes:[[205,28],[221,20],[255,20],[271,28]]},
  {x:251,left:208,right:300,
    crown:'M208 45Q207 3 251 4Q301 4 299 55Q245 42 208 45Z',
    seams:'M251 5Q223 9 220 43M251 5Q259 15 256 46M253 5Q282 13 287 51',
    bill:'M208 42Q229 38 257 46L244 51Q211 46 191 53Q183 54 187 50Z',
    trim:'M188 51Q210 43 245 49',holes:[[237,19],[270,20],[289,26]]},
  {x:252,left:202,right:302,
    crown:'M202 44Q198 2 252 4Q305 5 302 54Q258 49 202 44Z',
    seams:'M252 5Q229 12 225 46M252 5Q259 16 259 49M254 5Q290 18 293 51',
    bill:'M202 41L228 45Q217 48 204 48L174 52Q169 52 173 49Z',
    trim:'M174 50L206 46L222 46',holes:[[214,25],[243,20],[277,21]]},
  {x:241,left:199,right:287,
    crown:'M199 50Q193 5 241 4Q291 6 287 57Q274 59 264 59Q229 57 199 50Z M253 57C253 37 279 36 279 57Z',
    seams:'M241 5Q215 11 209 51M241 5Q235 12 237 54M241 5Q261 11 265 41M243 5Q280 13 284 55',
    bill:'M180 49L211 44L218 49L179 52Q172 52 180 49Z',
    trim:'M179 51L204 48',holes:[[223,23],[250,19],[273,23]],strap:[252,280,54]},
  {x:240,left:199,right:281,
    crown:'M199 55Q192 5 240 4Q288 5 281 55Q240 61 199 55Z M224 57C224 34 256 34 256 57Z',
    seams:'M240 4L240 39M239 5Q212 12 210 55M241 5Q268 12 270 55',
    holes:[[208,27],[224,21],[256,21],[272,27]],strap:[223,257,54]}
];

function styleCap({g,grain,view,fabric,ellipse,gradient,fill,line,inside,random}) {
  const {x,left,right,crown,seams,bill,trim,holes,strap}=capProfiles[view];
  function visor() {
    fill(bill,gradient([0,40,0,55],fabric(1.25),fabric(.85),fabric(.39)));
    line(bill,fabric(.49),.9);
    line(trim,fabric(1,.75,30),.64);
  }
  if(view===3) visor();
  const light=gradient([x-10,17,2,x,31,(right-left)*.54],
    fabric(1.11,1,23),fabric(1.04,1,8),fabric(.88),fabric(.6),fabric(.32));
  fill(crown,light);
  inside(crown,()=>{
    grain(2100,['#ffffff0c','#00000015'],()=>[
      left+(right-left)*random(),4+random()*54,.53,.27,-.4,Math.floor(random()*2)
    ]);
    line(seams,fabric(.5,.54),1.65);
    g.setLineDash([1,1.3]);
    g.save();g.translate(-1,0);line(seams,'#ffffff59',.51);g.restore();
    line(crown,fabric(1.36,.6,24),.67);
    for(const [x,y] of holes) {
      fill(ellipse(x,y,1.54,1.61),fabric(1.1,.86,16));
      fill(ellipse(x,y,1,1),fabric(.34));
    }
  });
  line(crown,fabric(.53),.64);
  fill(ellipse(x,4.1,4,1.86),fabric(.9,1,13));
  if(strap) {
    const [a,b,y]=strap;
    const d='M'+a+' '+y+'h'+(b-a)+'v5h'+(a-b)+'Z';
    fill(d,fabric(.92));line(d,fabric(.55),.68);
    for(let x=a+5;x<b-6;x+=3.6) fill(ellipse(x,y+2.5,.87,.87),fabric(.22));
    fill('M'+(b-6)+' '+(y-.6)+'h4v6h-4Z','#908e8d');
  }
  if(view<3) {
    const shadow=[
      'M208 46Q238 40 268 46L264 58Q237 50 212 58Z',
      'M214 44L259 44L257 56Q228 51 213 55Z',
      'M204 43L224 44L228 55L202 54Z'
    ][view];
    fill(shadow,gradient([0,45,0,56],'#190f0ba0','#180a0200'));
    visor();
  }
}

function styleBand({view,fabric,gradient,fill,line,inside},style) {
  // A close crop narrows the crown, especially behind the ear.
  const cropped=style==='crew' || style==='waves';
  const [a,b,p]=(cropped?[
    [202,274,'M203 37Q238 29 272 37Q275 42 274 52Q238 45 201.5 52Q201 43 203 37Z'],
    [213,294,'M215 34Q255 29 292 42Q295 48 294 56Q250 44 213 49Z'],
    [202,292,'M207 33L290 42Q293 49 292 56L202 48Z'],
    [201,281,'M205 37Q250 44 278 41Q281 48 280 56Q240 58 201 52Z'],
    [205,275,'M206 40Q240 45 273 40Q275 48 275 55Q240 60 205 55Q204 47 206 40Z']
  ]:[
    [199,277,'M199 37Q238 29 277 37Q278 45 275 52Q238 45 200 52Q198 44 199 37Z'],
    [211,298,'M211 34Q255 29 297 42Q299 50 297 56Q250 44 213 49Z'],
    [203,300,'M204 33L300 42Q301 49 299 56L202 48Z'],
    [201,285,'M201 37Q250 44 284 41Q286 48 284 56Q240 58 200 52Z'],
    [201,279,'M201 40Q240 45 279 40Q280 46 277 55Q240 60 203 55Z']
  ])[view];
  fill(p,gradient([a,0,b,0],fabric(.47),fabric(.99),fabric(1.12,1,10),fabric(.88),fabric(.45)));
  inside(p,()=>{
    line(p,fabric(.55,.62),2.4);
    for(let x=a+1;x<b;x+=1.19) line('M'+x+' 31l-1 29','#0000002e',.58);
  });
}
