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

// The frontal portrait validator intentionally rejects large yaw. Read the
// raw network output here instead. The visible eye is on the near cheek.
// Coordinates must be mapped out of the square crop, including mirror retries.
export function sideGuides(coords,frame,width,height) {
  if(coords.length!==478*3 || !Number.isFinite(frame.side) || frame.side<=0) return null;
  const scale=frame.side/256, flip=frame.mirror?-1:1;
  function point(i) {
    return {x:frame.x+flip*(coords[i*3]-128)*scale,y:frame.y+(coords[i*3+1]-128)*scale};
  }
  const dz=(coords[454*3+2]-coords[234*3+2])*scale;
  const dx=point(454).x-point(234).x, dir=Math.sign(dz)*flip;
  if(!dir || Math.abs(dz)<Math.abs(dx)*.93) return null;
  const iris=point(dz<0?473:468);
  const chin=point(199), nose=point(4), base=point(1);
  const span=chin.y-iris.y;
  if(span<Math.max(28,.075*height,.26*frame.side) || span>.7*frame.side ||
     Math.abs(point(468).x-point(473).x)>.54*span) return null;
  // A side view foreshortens the iris. Use the visible front of the eye
  // as the origin and use contour search to refine the three extrema.
  const eye={x:iris.x+dir*.043*span,y:iris.y-.023*span};
  const tip={x:nose.x,y:nose.y*.6+base.y*.4};
  const guides=[eye,tip,chin,point(168),point(195),point(0),point(17)];
  if(!guides.every(p=>p.x>=0 && p.x<width && p.y>=0 && p.y<height)) return null;
  if((tip.x-eye.x)*dir<.1*span || !measureSide(guides)) return null;
  return guides;
}

// Follow a continuous colour boundary through a narrow strip spanning the
// forehead, nose, lips and chin. Three manual markers are fixed. Seven
// network predictions are soft priors and may snap to the silhouette.
export function traceSide({data,width,height},marks) {
  const [eye,tip,chin,root,ridge,upper,lower]=marks;
  const auto=marks.length===7;
  const span=chin.y-eye.y, dir=Math.sign(tip.x-eye.x);
  const nose=dir*(tip.x-eye.x)/span, jaw=dir*(chin.x-eye.x)/span, h=(tip.y-eye.y)/span;
  if(span<Math.max(28,height*.075) || nose<=.1 || nose>.6 || h<=.19 || h>=.59 ||
     jaw<-.25 || jaw>.6) return null;
  const depth=p=>dir*(p.x-eye.x)/span;
  const level=p=>(p.y-eye.y)/span;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  // From the side the network may put the upper lip near the underside
  // of the nose. Keep its search centred in the mouth, below the philtrum.
  const topPrior=h+.44*(1-h), bottomPrior=h+.63*(1-h);
  const lipTop=auto?clamp((level(upper)+topPrior)/2,h+.42*(1-h),h+.53*(1-h)):h+.43*(1-h);
  const lipBottom=auto?clamp((level(lower)+bottomPrior)/2,lipTop+.08,.89):bottomPrior;
  const levels=[-.12,0,h*.54,h,h+.24*(1-h),lipTop,lipBottom,1];
  const depths=auto?[depth(root),depth(root),depth(ridge),nose+.025,
    depth(upper),depth(upper),depth(lower),jaw+.035]:
    [.14,.11,nose*.68,nose,nose*.53,nose*.48+jaw*.2,nose*.3+jaw*.48,jaw];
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
  const last=auto?174:160;
  for(let row=top;row<=last;row++) {
    const t=row*step;
    while(segment<levels.length-1 && t>levels[segment]) segment++;
    const blend=(t-levels[segment-1])/(levels[segment]-levels[segment-1]);
    const prior=depths[segment-1]*(1-blend)+depths[segment]*blend;
    const anchored=!auto && (row===Math.round(h/step) || row===160);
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
  for(let row=last;row>=top;row--) {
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
  if(auto) {
    const nosePoint=peak(h,.091,1), jawPoint=peak(1,.067,1);
    const lipRange=Math.min(.065,(lipBottom-lipTop)*.47);
    const minUpper=level(nosePoint)*.65+.35;
    const proposed=[eye,nosePoint,jawPoint,peak(-.01,.115,-1),peak(level(nosePoint)*.51,.012,1),
      peak(Math.max(lipTop,minUpper+lipRange),lipRange,1),peak(lipBottom,lipRange,1)];
    return measureSide(proposed)?proposed:measureSide(marks)?marks:null;
  }
  return [eye,tip,chin,peak(-.01,.105,-1),peak(h*.51,.012,1),
    peak(levels[5],.065,1),peak(levels[6],.058,1)];
}
