// A second photograph stays in the picker. Only eight unitless ratios,
// relative to the pupil-to-chin height, travel with the frontal portrait.
// Order on the picker: pupil, nose tip, chin, root, ridge, upper/lower lip.
export function validSideFit(v) {
  return Array.isArray(v) && v.length===8 && Array.from(v).every(Number.isFinite) &&
    v.slice(0,6).every(n=>n>=-.25 && n<=.6) && v[2]>.1 && v[2]>v[0] &&
    v[6]>.19 && v[6]<.59 && v[7]>v[6]+.1 && v[7]<.9;
}

export function measureSide(points) {
  if(points.length!==7) return null;
  const [eye,tip,chin,root,ridge,upper,lower]=points;
  const span=chin.y-eye.y, direction=Math.sign(tip.x-eye.x);
  const height=p=>(p.y-eye.y)/span;
  if(span<20 || Math.abs(height(root))>.22 || ridge.y<=root.y || ridge.y>=tip.y ||
     upper.y<=tip.y || lower.y<=upper.y || lower.y>=chin.y) return null;
  const values=[root,ridge,tip,upper,lower,chin].map(p=>direction*(p.x-eye.x)/span);
  values.push(height(tip),(height(upper)+height(lower))/2);
  const rounded=values.map(n=>Math.round(n*10000)/10000);
  return validSideFit(rounded)?rounded:null;
}

// Follow a continuous colour boundary through a narrow strip spanning the
// forehead, nose, lips and chin. Anchor the search at the two user-marked
// extrema. On weak edges keep the initial estimate and request review.
export function traceSide({data,width,height},[eye,tip,chin]) {
  const span=chin.y-eye.y, dir=Math.sign(tip.x-eye.x);
  const nose=dir*(tip.x-eye.x)/span, jaw=dir*(chin.x-eye.x)/span, h=(tip.y-eye.y)/span;
  if(span<Math.max(28,height*.075) || nose<=.1 || nose>.6 || h<=.19 || h>=.59 ||
     jaw<-.25 || jaw>.6) return null;
  const levels=[-.12,0,h*.54,h,h+.24*(1-h),h+.43*(1-h),h+.63*(1-h),1];
  const depths=[.14,.11,nose*.68,nose,nose*.53,nose*.48+jaw*.2,nose*.3+jaw*.48,jaw];
  const columns=129, step=1/160, start=-.22, top=-19, radius=Math.max(1,Math.round(span*.014));
  const offset=(x,y)=>(y*width+x)*4;
  function edge(x,y) {
    if(x-radius<0 || y-radius<0 || x+radius>=width || y+radius>=height) return 0;
    let score=0;
    for(let c=0;c<3;c++) {
      let diff=0;
      for(let dy=-radius;dy<=radius;dy+=radius) diff+=data[offset(x+radius,y+dy)+c]-data[offset(x-radius,y+dy)+c];
      score+=Math.abs(diff);
    }
    return Math.min(1,score/760);
  }
  const pos=i=>eye.x+dir*(start+i*step)*span;
  let previous=new Float64Array(columns),segment=1;
  const back=[];
  for(let row=top;row<=160;row++) {
    const t=row*step;
    while(segment<levels.length-1 && t>levels[segment]) segment++;
    const blend=(t-levels[segment-1])/(levels[segment]-levels[segment-1]);
    const prior=depths[segment-1]*(1-blend)+depths[segment]*blend;
    const anchored=row===Math.round(h/step) || row===160;
    const next=new Float64Array(columns),from=new Uint8Array(columns);
    for(let i=0;i<columns;i++) {
      const d=start+i*step-prior;
      let best=-Infinity;
      for(let j=Math.max(0,i-3);j<=Math.min(columns-1,i+3);j++) {
        const value=previous[j]-.052*(i-j)**2;
        if(value>best) { best=value; from[i]=j; }
      }
      next[i]=best+edge(Math.round(pos(i)),Math.round(eye.y+t*span))-d*d*(anchored?1800:17);
    }
    back.push(from);
    previous=next;
  }
  let col=previous.indexOf(Math.max(...previous));
  const path=[];
  for(let row=160;row>=top;row--) {
    path[row-top]={x:pos(col),y:eye.y+row*step*span};
    col=back[row-top][col];
  }
  function peak(level,range,sign) {
    let best=-Infinity,point;
    for(const p of path) {
      const error=((p.y-eye.y)/span-level)/range;
      if(Math.abs(error)>1) continue;
      const score=dir*sign*(p.x-eye.x)/span-.044*error*error;
      if(score>best) {best=score;point=p;}
    }
    return {x:Math.max(0,Math.min(width-1,point.x)),y:Math.max(0,Math.min(height-1,point.y))};
  }
  return [eye,tip,chin,peak(-.01,.105,-1),peak(h*.51,.012,1),
    peak(levels[5],.065,1),peak(levels[6],.058,1)];
}
