// Pan, zoom and rotate about the finger midpoint, in the coordinate system of
// the original bitmap. Normalized view coordinates run from −.5 to +.5.
function cropAnchor(frame,point) {
  const x=point.x*(frame.mirror?-1:1), y=point.y;
  const c=Math.cos(frame.angle), s=Math.sin(frame.angle);
  return [frame.side*(x*c-y*s),frame.side*(x*s+y*c)];
}

export function movePortrait(frame,from,to,width,height) {
  const [ax,ay]=cropAnchor(frame,from);
  const rotation=frame.angle-(to.angle-from.angle)*(frame.mirror?-1:1);
  const side=frame.side*from.distance/Math.max(1e-4,to.distance);
  const short=Math.min(width,height);
  const next={...frame,
    angle:Math.atan2(Math.sin(rotation),Math.cos(rotation)),
    side:Math.max(short/20,Math.min(Math.max(short*2,Math.max(width,height)),side))};
  const [bx,by]=cropAnchor(next,to);
  next.x=Math.min(width,Math.max(0,frame.x+ax-bx));
  next.y=Math.min(height,Math.max(0,frame.y+ay-by));
  return next;
}

export function attachPortraitControls(canvas,options) {
  const fingers=new Map();
  let start,base;
  function position(e) {
    const rect=canvas.getBoundingClientRect();
    return {x:(e.clientX-rect.left)/rect.width-.5,y:(e.clientY-rect.top)/rect.height-.5};
  }
  function gesture() {
    const [a,b]=fingers.values();
    if(!b) return {...a,angle:0,distance:1};
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,angle:Math.atan2(b.y-a.y,b.x-a.x),
      distance:Math.max(.015,Math.hypot(b.x-a.x,b.y-a.y))};
  }
  function restart() {
    if(!fingers.size) return;
    start=gesture();
    base={...options.frame()};
  }
  function change(frame,from,to) {
    const {width,height}=options.image();
    options.set(movePortrait(frame,from,to,width,height));
  }
  canvas.onpointerdown=e=>{
    if(!options.enabled() || e.button!==0 || fingers.size>=2) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId,position(e));
    restart();
  };
  canvas.onpointermove=e=>{
    if(!fingers.has(e.pointerId) || !options.enabled()) return;
    fingers.set(e.pointerId,position(e));
    change(base,start,gesture());
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(fingers.delete(e.pointerId)) restart();
  };
  canvas.addEventListener('wheel',e=>{
    if(!options.enabled() || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const focus={...position(e),angle:0,distance:1};
    const speed=e.deltaMode===0?.0018:e.deltaMode===1?.042:.24;
    change(options.frame(),focus,{...focus,distance:Math.exp(-speed*e.deltaY)});
  },{passive:false});
  canvas.onkeydown=e=>{
    if(!options.enabled() || e.ctrlKey || e.metaKey || e.altKey) return;
    const distance=e.shiftKey?.06:.012;
    const delta={ArrowLeft:{x:-distance},ArrowRight:{x:distance},ArrowUp:{y:-distance},
      ArrowDown:{y:distance},'+':{distance:1.1},'=':{distance:1.1},'-':{distance:1/1.1}}[e.key];
    if(!delta) return;
    e.preventDefault();
    const focus={x:0,y:0,angle:0,distance:1};
    change(options.frame(),focus,{...focus,...delta});
  };
  return ()=>fingers.clear();
}
