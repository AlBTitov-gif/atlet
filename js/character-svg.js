import { characterSettings } from './character.js';

// Восемь проекций. Одна геометрия для редактора, портрета и окрашивания мышц.
let characterSerial = 0;
export function characterSvg(settings, { frame = 0, portrait = false, face = '', heat = null } = {}) {
  const c = characterSettings(settings);
  const id = 'athlete-' + (++characterSerial);
  const angle = Math.min(frame, 8-frame);
  const back = angle >= 3, side = angle === 2, turn = angle % 2;
  const female = c.model === 'f';
  const [chest, waist, hip, limb] = {
    slim: [39,27,30,.82], regular: [43,34,34,.97],
    fit: [49,32,34,1.12], broad: [51,45,43,1.24],
  }[c.build];
  const depth = side ? .7 : turn ? .9 : 1;
  const W = Math.round((chest - (female ? 6 : 0))*depth);
  const T = Math.round((waist - (female ? 4 : 0))*(side ? .85 : 1));
  const H = Math.round((hip + (female ? 5 : 0))*(side ? .8 : 1));
  const dark = '#151828', white = '#f6f7ff';
  const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
  const line = (d, color, width, opacity = 1) => path(d,'none',`stroke="${color}" stroke-width="${width}" opacity="${opacity}" stroke-linecap="round" stroke-linejoin="round"`);
  const oval = (x,y,rx,ry,fill) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
  const paint = name => `url(#${id}-${name})`;
  const shade = (hex, f) => '#' + hex.slice(1).match(/../g).map(s => {
    const n = parseInt(s,16);
    return Math.round(f > 0 ? n+(255-n)*f : n*(1+f)).toString(16).padStart(2,'0');
  }).join('');
  const gradient = (name, color, shine = .19) =>
    `<linearGradient id="${id}-${name}" x2="95%" y2="28%"><stop stop-color="${shade(color,-.18)}"/><stop offset=".35" stop-color="${shade(color,shine)}"/><stop offset=".68" stop-color="${color}"/><stop offset="1" stop-color="${shade(color,-.32)}"/></linearGradient>`;
  const skin = paint('skin'), hair = paint('hair'), cloth = paint('cloth'), shorts = paint('shorts');
  const shadow = '#39152a', light = '#ffffff', ink = shade(c.hairColor,-.42);
  const wash = (d, fill, opacity) => path(d,fill,`opacity="${opacity}"`);
  function muscle(zone, d) {
    const tint = heat?.[zone];
    return tint ? path(d,tint.color,`data-zone="${zone}" data-pct="${tint.value.toFixed(1)}" opacity="${tint.opacity}"`) : '';
  }
  const both = draw => [-1,1].map(s => `<g transform="scale(${s} 1)">${draw(s)}</g>`).join('');
  const facePath = female
    ? 'M-32 58Q-33 25 0 25T32 58L30 76Q28 93 7 104Q0 108-7 104Q-28 93-30 76Z'
    : 'M-32 58Q-33 25 0 25T32 58L30 78L24 94L10 104Q0 108-10 104L-24 94L-30 78Z';
  const defs = gradient('skin',c.skin)+gradient('hair',c.hairColor,.14)+gradient('cloth',c.shirt)+gradient('shorts','#30364c')
    + `<clipPath id="${id}-face">${path(facePath,white)}</clipPath>`;

  function hairBack() {
    if (c.hair === 'shaved') return '';
    let shape = oval(0,55,36,38,hair);
    if (c.hair === 'bob' || c.hair === 'long') {
      const y = c.hair === 'bob' ? 106 : 168;
      shape += side ? path(`M-36 52L-10 56L-16 ${y-9}L-43 ${y}Z`,hair)
        : path(`M-37 61Q-37 16 0 17Q37 17 37 61Q37 ${y-20} 45 ${y-7}Q14 ${y+9} -9 ${y-4}L-13 ${y}Q-30 ${y} -44 ${y-9}Q-37 ${y-19} -37 61`,hair);
      if (!side) shape += both(() => line(`M24 37Q30 49 30 88T36 ${y-11}`,white,2,.1));
    }
    if (c.hair === 'bun') shape += oval(-depth*4-(side?26:turn?16:0),22,20,18,hair)
      +line(`M${-13-(side?26:turn?16:0)} 34q11 -4 23 0`,c.shirt,4);
    if (c.hair === 'curls') shape += Array.from({length:11},(_,i) => {
      const a = i*Math.PI/10;
      return oval(34*Math.cos(a),57-34*Math.sin(a),10,11,hair);
    }).join('');
    return shape;
  }

  function features() {
    const eye = s => oval(13,66,7.3,5.1,white)+oval(12.6,66,4.7,5.3,c.eyes)
      +oval(12.6,66,2.7,3.8,dark)+oval(12.6-s*1.5,64,1.3,1.3,white)
      +line('M6 65Q13 57 21 64'+(female?'l2 -2':''),dark,1.9)
      +line('M6 56Q13 52 21 56',ink,female?2.5:3.6)
      +oval(19,77,6,2.8,'#d7515738');
    return both(eye)+line('M0 69l-2 7 4 1',shadow,1.6,.38)
      +path('M-10 85Q0 88 10 85Q1 95-10 85',female?'#a23c4f':'#783735')
      +line('M-6 86.8Q0 89 6 86.8',white,1.5);
  }

  function eyewear() {
    return c.glasses === 'none' ? '' : both(() => path('M2 62Q14 59 24 62L22 71Q18 76 8 73Q3 72 2 62',c.glasses === 'dark' ? '#191e34' : '#dcf8ff30',`stroke="${dark}" stroke-width="2"`)
      +line('M24 63L31 62M0 64H2',dark,2)+line('M9 65l3 -2',white,1.5,.65));
  }

  function fringe() {
    switch (c.hair) {
      case 'shaved': return '';
      case 'crop': return path('M-34 64L-36 37Q-32 17-11 20Q11 14 29 24Q39 31 33 64L28 63L26 46Q0 41-26 46L-29 64Z',hair);
      case 'wave': return path('M-34 62Q-45 33-27 28Q-18 10 13 14Q23 15 34 8Q34 17 29 21Q47 32 32 64L28 63L24 41Q6 54-18 45L-12 42Q-28 41-29 63Z',hair)
        +line('M-19 33Q4 38 25 24M-10 27Q2 28 13 23',light,2.7,.16);
      case 'curls': return [-28,-16,-4,9,21,30].map((x,i)=>oval(x,[49,42,44,41,43,51][i],10,10,hair)).join('');
      case 'bun': return path('M-34 66Q-43 16 0 18Q41 16 34 66Q27 48 17 44Q0 35-17 44Q-27 48-34 66',hair)
        +both(()=>line('M26 42Q19 30 8 25',light,2,.14));
      default: return path('M-34 87Q-51 26-9 19Q41 12 35 70L32 88Q31 54 12 42Q-3 55-22 54Q-7 49-4 44Q-27 54-34 87',hair)
        +line('M-28 46Q-18 29 5 27',light,3,.14);
    }
  }

  function head() {
    const ear = oval(31,70,6,9,skin)+line('M32 68q3 -2 0 5',shadow,1.7,.4);
    if (back) return both(()=>ear)+path(facePath,skin)+hairBack()
      +(c.hair === 'shaved' || ['long','bob'].includes(c.hair) ? '' : path('M-32 59Q0 43 32 59L26 84Q0 101-26 84Z',hair))
      +(turn ? oval(26,69,6,9,skin) : '');
    if (side) return path('M-32 58Q-32 24 1 25Q31 25 31 55L30 65L37 74Q37 77 30 78L27 96Q25 103 13 102L-13 92Q-34 83-32 58',skin)
      +(c.hair==='shaved'?'':path('M-30 83Q-51 19 4 18Q36 17 34 45L12 42L1 66L-7 69L-12 89Z',hair))
      +oval(-2,70,6,9,skin)+oval(22,66,4,5,white)+oval(24,66,2.8,4,c.eyes)+line('M18 57l9 1',ink,3)
      +line('M21 86l7 1',shadow,1.8)
      +(c.glasses==='none'?'':line('M1 63L29 62L27 72L19 72L18 62',dark,2.5))
      +(c.beard==='none'?'':wash('M2 74L19 93L29 90L26 103L12 106L-4 98Z',ink,c.beard==='full'?1:.45));
    const photo = !turn && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(face);
    const beard = c.beard === 'none' ? '' : wash('M-30 68Q-24 88-10 91Q0 96 10 91Q24 88 30 68L27 92Q19 109 0 110Q-19 109-27 92Z',ink,c.beard==='full'?1:.45);
    const locks = c.hair==='long' ? both(()=>path('M30 57Q45 110 30 153Q26 135 20 119Q35 99 30 57',hair)) : '';
    return both(()=>ear)+path(facePath,skin)
      +`<g clip-path="${paint('face')}">`
      +(photo ? `<image href="${face}" x="-33" y="23" width="66" height="84" preserveAspectRatio="none"/>${eyewear()}`
        : `<g transform="translate(${turn?-12:0} 0) scale(${turn ? 0.8 : 1} 1)">${features()}${eyewear()}</g>`)
      +'</g>'+beard+locks+fringe();
  }

  function arm(s) {
    const x = side ? 0 : turn ? W*.72 : W-1;
    const spread = side ? -.05 : (H-W+30)/125;
    const scale = limb*(female ? 0.85 : 1);
    const upper = 'M-12 139Q-14 112 4 114Q19 116 14 150L11 174Q9 188 0 188Q-10 188-11 173Z';
    const fore = 'M-10 174Q-18 194-6 226L6 226Q16 194 10 174Z';
    const cap = 'M-13 142Q-16 112 3 114Q18 115 15 145Q1 137-13 142';
    const front = back ? 'triceps' : 'biceps', rear = back ? 'biceps' : 'triceps';
    return `<g transform="scale(${s} 1) translate(${x} 0) matrix(${scale} 0 ${spread} 1 ${-spread*119} 0)">`
      +path(upper,skin)+path(fore,skin)
      +wash('M8 147L12 145L10 176Q14 193 5 223L3 211Q8 193 4 183Z',shadow,.18)
      +muscle(front,side?'M-10 140L1 140L0 176Q-12 178-10 140':'M-10 140Q0 135 9 140Q13 181-4 178Q-12 174-10 140')
      +(turn||side ? muscle(rear,'M1 139L14 141Q12 176 4 177Z') : '')
      +path(cap,c.kit==='tee'?cloth:skin)+muscle('shoulders',cap)
      +muscle('forearms','M-10 181Q0 185 10 181Q13 197 5 216L-5 216Q-13 201-10 181')
      +path('M-6 224Q-11 230-10 240L-7 239L-5 249Q-1 256 6 250L9 240L6 224Z',skin)
      +line('M-5 237l2 11M1 240l2 10',shadow,1,.32)
      +path('M-7 215H7V226H-7Z',dark)+line('M-6 219H6',c.shirt,2)+'</g>';
  }

  function leg(s) {
    const x = side ? 0 : H*(turn ? 0.4 : 0.51);
    const spread = side ? .015 : (turn ? 0.036 : 0.052);
    const scale = H/36*(side?1.32:1);
    const shin = 'M-13 307Q-18 327-14 351L-7 400H8Q9 378 15 355Q20 334 13 307Z';
    const thigh = 'M-17 230Q-20 276-13 317Q0 328 13 317Q23 255 17 232Z';
    const front = back?'hamstrings':'quads', rear = back?'quads':'hamstrings';
    const shoe = 'M-10 400L9 399Q10 409 22 416Q29 420 24 429L-10 429Q-16 424-10 400';
    return `<g transform="scale(${s} 1) translate(${x} 0) matrix(${scale} 0 ${spread} 1 ${-spread*230} 0)">`
      +path(shin,skin)+path(thigh,skin)+wash('M-15 263Q-12 300-6 312L-10 344L-6 388L-14 351L-13 315L-18 263Z',shadow,.18)
      +path('M-18 224H16Q23 242 19 274L-17 269Z',shorts)
      +line('M14 233L15 267',c.shirt,3)
      +muscle(front,side?'M-16 254H0L-2 311Q-15 303-16 254':'M-16 252Q0 247 16 255Q14 305 1 312Q-14 313-16 252')
      +(turn||side ? muscle(rear,'M3 253H18Q18 300 5 311Z') : '')
      +muscle('calves','M-12 324Q2 329 13 324Q18 351 3 377Q-12 369-12 324')
      +line('M-8 314Q-1 320 7 315',shadow,1.8,.26)
      +path('M-10 378H11L9 409H-9Z',white)+line('M-9 383H10M-9 388H10',dark,2)
      +`<g transform="scale(${side ? -s*1.35 : turn ? -s : back ? 0.84 : 1} 1)">`
      +path(shoe,dark)+path('M-12 420Q8 424 25 422L25 429H-11Z',white)
      +line('M-6 410L1 417L13 413',c.shirt,3)+line('M5 406l6 -1M8 410l6 -1',white,1.7)
      +'</g></g>';
  }

  function torso() {
    const cut = c.kit==='tee'?1:.72;
    const body = `M-15 105L-${W*cut} 114L-${W} 148Q-${W-1} 167 -${T} 183L-${H} 220Q0 228 ${H} 220L${T} 183Q${W-1} 167 ${W} 148L${W*cut} 114L15 105Z`;
    const pants = `M-${H} 214Q0 220 ${H} 214L${H} 253L0 249L-${H} 253Z`;
    return path(pants,shorts)
      +(back||side ? both(()=>muscle('glutes',`M1 225L${H-2} 222Q${H+2} 260 3 248Z`)):'')
      +path(`M-13 86H13L15 105L${W} 116L${W} 151H-${W}L-${W} 116L-15 105Z`,skin)
      +wash('M-13 91H13L15 108L0 120L-14 105Z',shadow,.24)
      +path(body,cloth)
      +both(()=>wash(`M${W*cut} 114L${W} 148L${T} 183L${H} 220L${H-10} 221L${T-8} 179Z`,dark,.18))
      +(c.kit==='stripe'?path(`M-${W-1} 151L${W-3} 131L${W} 147L-${W-6} 167Z`,dark)
        +line(`M-${W-6} 172L${W-3} 152`,dark,3):'')
      +(back ? line('M-10 132l10 -6 10 6M-10 139l10 -6 10 6',dark,3) : line(`M${W*.45} 128l4 -6 4 6`,dark,2.4))
      +path(`M-15 105Q0 ${back?116:136} 15 105Z`,skin)
      +line(`M-16 106Q0 ${back?118:138} 16 106`,dark,3)
      +both(s => {
        if (side && s===1) return muscle('back',`M3 121L${W-2} 147L${T-2} 184L3 203Z`);
        if (back) return muscle('back',`M2 122L${W*.63} 116L${W-2} 149L${T-2} 180L4 206Z`);
        return muscle('chest',`M2 129L${W*.68} 121L${W-3} 148Q${W-6} 161 2 157Z`)
          +muscle('core',`M2 162L${T-3} 161L${T-7} 199L2 211Z`);
      })
      +line(`M-${H} 218Q0 224 ${H} 218`,dark,6)
      +(back?'':line('M-2 221l-3 10M1 221l5 8',light,1.6));
  }
  const headTransform = `translate(0 6) scale(${side ? -1 : turn ? 0.94 : 1} .95)`;
  const figure = (side?'':leg(-1))+leg(1)+(side?'':arm(-1))
    +(!turn&&!side?arm(1):'')
    +(!back?`<g transform="${headTransform}">${hairBack()}</g>`:'')
    +torso()+((turn||side)?arm(1):'')
    +`<g transform="${headTransform}" opacity="${heat && back && c.hair==='long' ? .74 : 1}">${head()}</g>`;
  return `<svg class="athlete-svg" viewBox="${portrait?'-69 0 138 138':'-124 0 248 445'}" aria-hidden="true">
    <defs>${defs}</defs><g transform="scale(${frame>4?-1:1} 1)">${figure}</g></svg>`;
}
