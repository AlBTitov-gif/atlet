// The pre-editor male illustrations are 480 × 800. Coordinates here are in
// those plates, including the original stance, hands, feet and clothing.
// Adjacent views are never blended. Muscle colours follow the same pixels.
function easePlate(a,b,x) {
  if(a<b) {
    if(x<=a) return 0;
    if(x>=b) return 1;
  } else {
    if(a===b) return x>=b?1:0;
    if(x<=b) return 1;
    if(x>=a) return 0;
  }
  const t=(x-a)/(b-a);
  return t*t*(3-2*t);
}
function rowValue(y,knots,col=1) {
  if(y<=knots[0][0]) return knots[0][col];
  for(let i=1;i<knots.length;i++) {
    const a=knots[i-1],b=knots[i];
    if(y<=b[0]) return a[col]+(b[col]-a[col])*(y-a[0])/(b[0]-a[0]);
  }
  return knots[knots.length-1][col];
}

// Shape-preserving interpolation of muscle boundaries and garment seams.
export function plateCurve(y,knots) {
  if(y<=knots[0][0]) return knots[0][1];
  for(let i=1;i<knots.length;i++) {
    const a=knots[i-1],b=knots[i];
    if(y>b[0]) continue;
    const length=b[0]-a[0],d=(b[1]-a[1])/length;
    if(!d) return a[1];
    const prev=knots[i-2],next=knots[i+1];
    const l=prev?(a[1]-prev[1])/(a[0]-prev[0]):0;
    const r=next?(next[1]-b[1])/(next[0]-b[0]):0;
    const left=d*l>0?2*l*d/(d+l):0;
    const right=d*r>0?2*r*d/(d+r):0;
    const t=(y-a[0])/length;
    return a[1]+t*t*(3-2*t)*(b[1]-a[1])+length*t*(1-t)*((1-t)*left-t*right);
  }
  return knots.at(-1)[1];
}

// Visible forearm and fingertips in both profiles.
const palmOutline=[
  [190,238,300],[203,239,300],[222,239,296],[238,240,292],[245,241,289],
  [250,244,287],[255,250,286],[260,253,285],[270,249,285],[280,245,284],
  [290,243,283],[300,242,281],[310,242,279],[318,242,276],[328,241,271],[336,240,268],
  [346,238,263],[354,236,261],[358,232,261],[360,225,261],[366,220,257],
  [370,216,257],[374,216,256],[378,212,255],[382,209,255],[386,208,254],
  [388,209,254],[389,224,254],[400,221,252],[412,218,250],[422,216,247],
  [426,216,246],[428,224,245],[439,223,236]
];
const palmTips=[[215,425],[219,427],[222,423],[225,435],[229,438],
  [231,432],[233,436],[236,436],[239,428],[242,431],[245,424],[248,421]];
export function profileArmCoverage(x,y) {
  if(y<190 || y>439 || x<204 || x>302) return 0;
  const inset=easePlate(300,320,y)*easePlate(372,355,y);
  const left=rowValue(y,palmOutline)+inset,right=rowValue(y,palmOutline,2)-easePlate(324,300,y)-1.25*inset;
  let alpha=easePlate(left-1.6,left+.9,x)*easePlate(right+1.5,right-.9,x);
  if(y>379 && y<389) {
    const edge=rowValue(y,[[379,224],[382,219],[386,216],[389,212]]);
    alpha*=1-easePlate(edge-1,edge+1,x)*easePlate(225,223,x);
  }
  if(y>420) alpha*=easePlate(-1.1,1.1,rowValue(x,palmTips)-y);
  return alpha;
}
