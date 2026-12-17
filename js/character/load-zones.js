// Paired bands along the surface, from ankle to wrist. A cross-section
// selects the front or the back of each band. No averaging of percentages
// between adjacent muscles (that would invent a yellow group at 0/100).
export const loadBands=[
  'calves','quads','core','chest','shoulders','biceps','forearms',
  'calves','hamstrings','glutes','back','shoulders','triceps','forearms',
];

function span(v) { return Math.min(1,Math.max(0,.5+v)); }
function between(a,b,t) { return a+(b-a)*t; }

// Store continuous coordinates, not vertex colours. Boundaries lie halfway
// between consecutive integers. The renderer resolves them per pixel after
// interpolation, so even large triangles get a narrow, antialiased edge.
export function muscleZones(surface,local,{joints,base}) {
  const {shoulder,elbow,knee,size}=joints;
  const result=new Float32Array(local.length/4*3);
  for(let i=0;i<local.length;i+=4) {
    const x=Math.abs(local[i]),y=local[i+1],z=local[i+2],along=local[i+3];
    if(y>.9) continue;
    const arm=surface.parts[i]/255;
    const lateral=x/shoulder[0];
    const hip=span((y-.46)/.13);
    const middle=between(size.thigh[3],size.hips[3],hip);
    const trunk=between(size.waist[3],size.chest[3],span((y-.686)/.13));
    let depth=z-between(middle,trunk,span((y-.554)/.13));
    const thigh=(x-size.thigh[1])/(size.thigh[0]*.165);
    // Independent anterior and posterior borders meet on the flank.
    // The pec line and the gluteal fold are at different heights.
    const fold=Math.min(.49,.43+.024*thigh*thigh+.009*thigh);
    const pec=(base===166 ? .695 : .707)+.075*(Math.min(.86,lateral)-.416)**2;
    const lower=span((y-knee[1]/base-.008*thigh*thigh)/.09);
    let front=lower+span((y-.5-.026*lateral)/.075)+span((y-pec)/.075);
    let back=lower+span((y-fold)/.075)+span((y-.552-.011*lateral)/.075);
    if(arm>0 || y>.705) {
      // Continue around the cap without a hard change of coordinate
      // system at the armpit. The inner edge curves into the chest.
      const border=.83-2.37*(y-.759)+6*(y-.777)**2;
      const cap=span((lateral-border)/.23)*span((y-.718)/.047);
      const limb=span((arm-.41)/.37);
      const shoulderEdge=.745-.013*span((lateral-1.11)/.34);
      const upper=span((shoulderEdge-y)/.066);
      const armBand=4+upper+span((along-.971)/.28);
      const armWeight=limb*span((.758-y)/.04);
      // The lateral cap is always a shoulder. The chest field must never
      // wrap around a wide arm when the source pose changes with weight.
      front=between(front+cap,armBand,armWeight);
      back=between(back+cap,armBand,armWeight);
      front=Math.max(front,4*limb);
      back=Math.max(back,4*limb);
      depth=between(depth,z-between(shoulder[2],elbow[2],along)-.36,limb);
    }
    const j=i/4*3;
    result[j]=front;
    result[j+1]=back;
    result[j+2]=depth;
  }
  return result;
}
