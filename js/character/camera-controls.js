// Camera position is a fraction of the original viewport. Keep the point
// between two fingers stationary while magnifying, even after a previous pan.
export const defaultLens=Object.freeze({scale:1,x:.5,y:.5});

export function changeLens(original,from,to,maximum=4) {
  const scale=Math.min(maximum,Math.max(1,original.scale*to.radius/Math.max(1,from.radius)));
  if(scale<1.005) return defaultLens;
  const edge=.5/scale;
  const center=key=>Math.min(1-edge,Math.max(edge,
    original[key]+(from[key]-.5)/original.scale-(to[key]-.5)/scale));
  return {scale,x:center('x'),y:center('y')};
}

export function attachCamera(canvas,actions) {
  const contacts=new Map();
  let drag,pinch;
  function location(e) {
    const rect=canvas.getBoundingClientRect();
    return {x:e.clientX-rect.left,y:e.clientY-rect.top};
  }
  function frame() {
    const [a,b]=contacts.values();
    return {x:(a.x+b.x)/(canvas.clientWidth*2),y:(a.y+b.y)/(canvas.clientHeight*2),
      radius:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0 || !actions.enabled() || contacts.size>=2) return;
    const pos=location(e);
    contacts.set(e.pointerId,pos);
    canvas.setPointerCapture(e.pointerId);
    if(contacts.size===2) {
      drag=null;
      pinch=actions.canZoom()?{lens:actions.lens(),from:frame()}:null;
    } else {
      drag={...pos,angle:actions.angle(),lens:actions.lens(),pan:e.shiftKey};
    }
  };
  canvas.onpointermove=e=>{
    if(!contacts.has(e.pointerId)) return;
    const pos=location(e);
    contacts.set(e.pointerId,pos);
    if(pinch && contacts.size===2) {
      actions.zoom(changeLens(pinch.lens,pinch.from,frame()));
    } else if(drag) {
      const dx=pos.x-drag.x,dy=pos.y-drag.y;
      if(!drag.moved && Math.hypot(dx,dy)<5) return;
      drag.moved=true;
      if(drag.pan && drag.lens.scale>1) {
        const center={x:.5,y:.5,radius:1};
        actions.zoom(changeLens(drag.lens,center,{x:.5+dx/canvas.clientWidth,y:.5+dy/canvas.clientHeight,radius:1}));
      } else actions.turn(drag.angle-dx*230/canvas.clientWidth);
    }
  };
  function release(e) {
    if(!contacts.delete(e.pointerId)) return;
    pinch=drag=null;
  }
  canvas.onpointerup=e=>{
    if(contacts.has(e.pointerId) && drag && !drag.moved) actions.tap(location(e));
    release(e);
  };
  canvas.onpointercancel=canvas.onlostpointercapture=release;
  canvas.ondblclick=actions.cycle;
  canvas.addEventListener('wheel',e=>{
    if(!actions.canZoom() || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const pos=location(e);
    const anchor={x:pos.x/canvas.clientWidth,y:pos.y/canvas.clientHeight,radius:1};
    const delta=e.deltaMode?e.deltaY*20:e.deltaY;
    actions.zoom(changeLens(actions.lens(),anchor,{...anchor,radius:Math.exp(-delta*.002)}));
  },{passive:false});
  canvas.onkeydown=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight') {
      e.preventDefault();
      actions.turn(actions.angle()+(e.key==='ArrowLeft'?-15:15));
    } else if(actions.canZoom() && ['-','+','=','0'].includes(e.key)) {
      e.preventDefault();
      const center={x:.5,y:.5,radius:1};
      actions.zoom(e.key==='0'?defaultLens:changeLens(actions.lens(),center,{...center,radius:e.key==='-'?.8:1.25}));
    }
  };
}
