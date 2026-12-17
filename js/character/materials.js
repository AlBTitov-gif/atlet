// Orthographic studio camera. Preserve anatomical coordinates for the surface
// classification, while lighting the deformed geometry in view space.
export const athleteVertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
layout(location=3) in vec4 local;
layout(location=4) in vec4 part;
layout(location=5) in vec3 face;
layout(location=6) in vec3 detail;
layout(location=7) in vec3 natural;
layout(location=8) in float posterior;
out float rearBand;
uniform vec4 camera;
uniform vec2 rotation;
uniform float pivot;
out vec3 n;
out vec3 detailUV;
out vec3 naturalUV;
out vec4 p;
out vec4 zone;
out vec3 photo;
out vec2 tex;
vec3 turn(vec3 a) {
  return vec3(rotation.x*a.x+rotation.y*a.z, a.y, rotation.x*a.z-rotation.y*a.x);
}
void main() {
  vec3 q = turn(position - vec3(0.,camera.x,pivot));
  gl_Position = vec4((q.x-camera.w)*camera.z,q.y*camera.y,-q.z*.009,1.);
  n = turn(normal);
  detailUV = detail;
  naturalUV = natural;
  p = local;
  zone = part;
  rearBand = posterior;
  photo = face;
  tex = vec2(uv.x,1.-uv.y);
}`;

export const athleteFragment = `#version 300 es
precision highp float;
in vec3 n;
in vec3 detailUV;
in vec3 naturalUV;
in vec4 p;     // original x, relative height, original z, arm-axis distance
in vec4 zone;  // arm influence, anatomical band, ambient visibility, depth from bone
in float rearBand;
uniform vec4 loads[14];
in vec3 photo; // portrait u,v, seam weight
in vec2 tex;
out vec4 color;
uniform sampler2D material;
uniform sampler2D portrait;
uniform sampler2D bodyDetail;
uniform sampler2D naturalSkin;
uniform sampler2D moustache;
uniform int sunglasses;
uniform int shoes;
uniform int eyeTint;
uniform vec3 leftIris;
uniform vec3 rightIris;
uniform float definition;
uniform int piece; // skin, eyes, brows, lashes, hair, frames, lenses
uniform int kit;
uniform int beard;
uniform float female;
uniform float hem;
uniform float tone;
uniform float likeness;
uniform float mapOpacity;
uniform vec3 skin;
uniform vec3 hair;
uniform vec3 iris;
uniform vec3 shirt;
uniform vec3 shortsColor;

float sat(float v){return clamp(v,0.,1.);}
float hash(vec2 v) {
  vec3 v3=fract(vec3(v.xyx)*.1031);
  v3+=dot(v3,v3.yzx+33.33);
  return fract((v3.x+v3.y)*v3.z);
}
float band(float x, float center, float width) {
  float aa=max(fwidth(x)*.63,.00023);
  return 1.-smoothstep(width-aa,width+aa,abs(x-center));
}

// Natural skin texture follows the neutral body's vertices, including the
// landmarks at the joints. Remove broad baked shadows before relighting.
vec3 relaxedSkin(vec3 albedo,out float coverage) {
  coverage=0.;
  float y=p.y;
  if(y<.018 || y>.88) return albedo;
  float facing=naturalUV.z;
  float weight=smoothstep(.045,.64,abs(facing))*smoothstep(.02,.069,y)*(1.-smoothstep(.798,.845,y));
  if(weight<.002) return albedo;
  vec2 uv=vec2(facing>0.?naturalUV.x:1.-naturalUV.x,naturalUV.y);
  vec3 ref=texture(naturalSkin,uv).rgb;
  vec3 blurred=textureLod(naturalSkin,uv,3.45).rgb;
  float l=dot(ref,vec3(.29,.57,.14)), localLight=dot(blurred,vec3(.29,.57,.14));
  float valid=smoothstep(.04,.16,ref.r-ref.b)*smoothstep(.16,.31,l);
  valid*=smoothstep(.047,.126,blurred.r-blurred.b);
  // The reference hem and the actual garment can differ by a few pixels.
  // Fade at all three seams before mip filtering mixes cloth with skin.
  if(zone.x<.21) {
    if(y<.49) weight*=1.-smoothstep(.40,.434,y);
    else weight*=smoothstep(.567+.014*female,.591+.014*female,y);
    if(female>.5 && y<.76) weight*=1.-smoothstep(.647,.68,y);
  }
  float level=.596+.098*smoothstep(.30,.77,y);
  float coarse=clamp(.85*(localLight-level)+.026,-.22,.18);
  float fine=clamp((l-localLight)*1.68,-.37,.26);
  vec3 detail=skin*(1.+coarse+fine)+.20*(ref-vec3(l)*vec3(1.26,.94,.763));
  coverage=weight*valid*.96*(1.-.93*smoothstep(.54,.96,definition));
  return mix(albedo,detail,coverage);
}

// Anterior and posterior muscle detail and cloth folds share a fitted UV
// channel. Keep the 3D lighting at grazing angles and in silhouette. Colours,
// the fit of each garment and the silhouette always come from the character.
vec3 relief(vec3 albedo,float dressed,out float coverage) {
  coverage=0.;
  float y=p.y;
  if(y<.016 || y>.884) return albedo;
  float facing=detailUV.z;
  float weight=smoothstep(.03,.53,abs(facing))*smoothstep(.016,.052,y)*(1.-smoothstep(.798,.845,y));
  if(weight<.002) return albedo;
  vec2 uv=vec2(facing>0.?detailUV.x:1.-detailUV.x,detailUV.y);
  vec3 ref=texture(bodyDetail,uv,-.47*mapOpacity).rgb;
  vec3 blurred=textureLod(bodyDetail,uv,3.55).rgb;
  float l=dot(ref,vec3(.29,.57,.14));
  float localLight=dot(blurred,vec3(.29,.57,.14));
  if(dressed>.1) {
    // Limit folds to the same material; never stamp a source garment edge.
    if(y>.545 && (kit!=0 || female<.5)) return albedo;
    float garment=smoothstep(.002,.047,ref.b-ref.r)*smoothstep(.05,.13,l);
    if(y<.55 && hem<.40) garment*=smoothstep(.444,.469,y);
    float wrinkled=clamp((l-localLight)*5.5,-.31,.27);
    float panel=clamp((localLight-.135)*1.95,-.14,.11);
    return albedo*(1.+weight*garment*(wrinkled+panel));
  }
  float valid=smoothstep(.03,.162,ref.r-ref.b)*smoothstep(.15,.295,l);
  float muscle=definition*(1.-.23*female);
  float hands=smoothstep(1.76,2.1,p.w);
  float toneDetail=mix(muscle*mix(.32,1.,smoothstep(.15,.64,muscle)),.27+.20*muscle,hands);
  weight*=valid*toneDetail;
  weight*=mix(1.,smoothstep(.073,.157,blurred.r-blurred.b),smoothstep(.789,.841,y));
  if(zone.x<.18) {
    weight*=smoothstep(.006,.026,abs(y-.565-.014*female));
    if(female>.5 && y<.76) weight*=1.-smoothstep(.658,.684,y);
  }
  float chest=smoothstep(.692,.718,y)*(1.-smoothstep(.764,.79,y))*(1.-smoothstep(.08,.31,zone.x));
  if(facing>0. && female<.5) weight=mix(weight,valid,smoothstep(.31,.75,weight)*chest);
  float key=.572+.088*smoothstep(.59,.82,y);
  float contrast=clamp(.65*(localLight/key-1.)+.039,-.24,.165);
  float fine=clamp((l-localLight)*1.72,-.37,.28);
  vec3 detail=skin*(1.+contrast+fine);
  detail+=.14*(ref-vec3(l)*vec3(1.26,.94,.763));
  coverage=weight;
  return mix(albedo,detail,weight);
}

vec3 fabric(vec3 albedo, out float dressed) {
  float x=abs(p.x),y=p.y;
  float arm=smoothstep(.04,.77,zone.x);
  float lower=.562+.015*female+.005*smoothstep(0.,16.,x);
  float skirt=min(lower-y,y-hem);
  float cover=(1.-arm)*smoothstep(-.001,.001,skirt);
  float waistband=smoothstep(lower-.026,lower-.023,y);
  vec3 pants=mix(shortsColor,shortsColor*.58,waistband);
  float edge=band(y,lower-.024,.0008)+band(y,hem+.006,.0007);
  float stripe=band(p.z,2.1,1.05)*smoothstep(11.,16.,x);
  pants=mix(pants,shortsColor*1.32,sat(edge));
  pants=mix(pants,mix(vec3(1.),shirt,.77),stripe*.67);
  pants*=1.+.037*cos(x*8.5)*waistband;
  float front=smoothstep(0.,8.,p.z);
  float collar=.835-.034*front+.0023*x;
  float top=mix(.546,.684,float(kit==0));
  float neckLine=max(y-collar,(y-.854)*.7);
  float strap=1.-smoothstep(12.1+83.*(.834-y),12.65+83.*(.834-y),x);
  float sleeve=kit==2?smoothstep(.448,.47,p.w)*smoothstep(.31,.53,zone.x):smoothstep(.316,.34,zone.x);
  float torso=smoothstep(-.001,.001,y-top)*(1.-smoothstep(-.001,.001,neckLine))*(1.-sleeve);
  if(kit!=2) torso*=strap;
  if(kit==0 && female<.5) torso=0.;
  // The women's sports top and shorts remain opaque for every shape.
  if(female>.5 && y>.693 && y<.79 && zone.x<.18) torso=1.;
  vec3 tee=shirt;
  float seam=band(y,top+.011,.0012)+band(neckLine,-.008,.0015);
  tee*=1.+.11*seam;
  tee*=mix(.72,1.,smoothstep(top+.013,top+.016,y));
  tee*=mix(1.,.65,smoothstep(-.009,-.007,neckLine));
  if(kit!=0) {
    float folds=sin(480.*(y+.0018*x)+.7*sin(x*.82+p.z*.47));
    tee*=1.+.037*folds*(1.-smoothstep(.016,.09,y-top));
  }
  if(kit==2) {
    float cuff=band(p.w,.402,.004)+band(p.w,.42,.004);
    tee*=1.-smoothstep(.38,.46,p.w)*.14+.15*cuff;
    tee*=1.-.085*band(zone.x,.26,.012);
  }
  if(kit==3) {
    float diag=band(y-.0019*p.x,.737,.027);
    tee=mix(tee,shortsColor,diag*.87);
    tee=mix(tee,vec3(.88),band(y-.0019*p.x,.772,.002));
  }
  vec2 logo=vec2(p.x-8.3,(y-.767)*172.);
  if(logo.x> -1.42 && logo.x<1.42 && p.z>7. && abs(logo.y+.85*abs(logo.x)-.46)<.28) tee=mix(tee,vec3(.96),.85);
  dressed=max(cover,torso);
  return mix(mix(albedo,pants,cover),tee,torso);
}

vec3 applyBeard(vec3 base) {
  if(beard==0) return base;
  float ax=abs(p.x);
  float y=(p.y-mix(.9381,.9336,female))*mix(178.,166.,female);
  float z=p.z+female*3.86;
  float a=abs(y+7.13-.65*female);
  float line=-6.7+.094*ax*ax;
  float cheek=(1.-smoothstep(line-.9,line+.9,y))*smoothstep(.2,1.95,ax);
  float above=smoothstep(-7.3,-6.5,y)*(1.-smoothstep(-5.83,-5.,y+.13*ax))*(1.-smoothstep(2.5,3.6,ax));
  float jaw=1.-smoothstep(-10.2,-8.6,y);
  float mask=max(above,max(cheek,jaw))*smoothstep(4.4,8.5,z)*smoothstep(-13.7,-11.2,y)*
    smoothstep(.73,1.05,length(vec2(ax/2.98,a/1.26)));
  if(beard==3) mask=above*smoothstep(7.,11.,z);
  if(beard==4) mask*=1.-smoothstep(3.0,3.9,ax);
  vec2 uv=vec2(.52+p.x*.032,.39-y*.0308+female*.014);
  vec3 pigment=texture(moustache,uv).rgb;
  float shade=dot(pigment,vec3(.3,.56,.14));
  float grains=hash(floor(tex*4270.));
  float density=clamp(1.13-1.42*shade+.42*(grains-.5),.05,1.);
  float amount=beard==1?.49*density:.29+.68*density;
  return mix(base,hair*(.32+1.57*shade+.23*grains),mask*amount);
}

vec3 photoColor() {
  vec3 rgb=texture(portrait,photo.xy).rgb;
  if(eyeTint==0) return rgb;
  float a=distance(photo.xy,leftIris.xy)/max(.001,leftIris.z);
  float b=distance(photo.xy,rightIris.xy)/max(.001,rightIris.z);
  float d=min(a,b);
  float l=dot(rgb,vec3(.31,.53,.16));
  float mask=smoothstep(.22,.41,d)*(1.-smoothstep(.79,.99,d))*(1.-smoothstep(.64,.82,l));
  rgb=mix(rgb,iris*(.34+1.85*l),mask*.89);
  return rgb;
}

vec4 loadBand(float coord, int offset) {
  float band=clamp(coord,0.,6.);
  int i=min(5,int(band));
  float aa=clamp(.65*fwidth(band),.04,.13);
  float split=smoothstep(.5-aa,.5+aa,band-float(i));
  return mix(loads[i+offset],loads[i+offset+1],split);
}

// Preserve the luminance of the lit surface as in the original colour
// blend mode. Boundaries follow the body, even on a rotated, posed limb.
vec3 trainingColor(vec3 lit, float relative, float dressed, vec3 light) {
  vec4 ink=mix(loadBand(rearBand,7),loadBand(zone.y,0),smoothstep(-.46,.46,zone.w));
  float x=abs(p.x);
  float neck=mix(.857,.814+.0035*x,smoothstep(-3.,4.,zone.w));
  float mask=smoothstep(.061,.069,p.y)*(1.-smoothstep(neck-.004,neck+.004,p.y))
             *(1.-smoothstep(1.97,2.025,p.w));
  // Keep the front of the shorts. On the back, show the gluteal group.
  float belt=kit==0 ? .562+.015*female+.005*smoothstep(0.,16.,x) : .546;
  float shorts=smoothstep(.433,.436,p.y)*(1.-smoothstep(belt-.001,belt+.001,p.y));
  float keep=max(smoothstep(-2.,-.8,zone.w),smoothstep(belt-.027,belt-.023,p.y));
  mask*=1.-shorts*keep*(1.-smoothstep(.15,.55,zone.x));
  float brightness=dot(light,vec3(.3,.59,.11));
  // Retain a little extra local contrast at phone scale.
  relative=1.+1.28*(relative-1.);
  float shade=clamp(.684*relative*brightness,.13,.93);
  shade=mix(shade,.61*brightness,dressed);
  float target=.84*shade+.16*dot(ink.rgb,vec3(.3,.59,.11));
  vec3 chroma=ink.rgb-dot(ink.rgb,vec3(.3,.59,.11));
  float low=min(min(chroma.r,chroma.g),chroma.b);
  float high=max(max(chroma.r,chroma.g),chroma.b);
  float limit=min(target/max(.001,-low),(1.-target)/max(.001,high));
  vec3 dyed=vec3(target)+chroma*min(1.05,limit);
  return mix(lit,dyed,mask*ink.a*1.1);
}

void main(){
  vec3 N=normalize(n);
  vec4 sampleColor=texture(material,tex);
  float visibility=clamp(zone.z,.13,1.);
  float alpha=1.;
  vec3 base;
  float dressed=0., gloss=.032;
  float overlay=0., bodyCoverage=0.;
  if(piece==0) {
    if(shoes!=0 && p.y<.082) discard;
    vec3 neutral=mix(vec3(.864,.659,.548),vec3(.817,.637,.532),female);
    base=fabric(sampleColor.rgb*skin/neutral,dressed);
    float naturalCoverage=0.;
    if(dressed<.1) base=relaxedSkin(base,naturalCoverage);
    base=relief(base,dressed,bodyCoverage);
    bodyCoverage=mix(naturalCoverage*.77,1.,bodyCoverage);
    if(photo.z>.001 && likeness>.001) {
      overlay=photo.z*likeness;
      base=mix(base,photoColor(),overlay);
    }
    if(p.y>.845) base=applyBeard(base);
    gloss=mix(.054,.026,dressed);
    if(dressed>.1) base*=1.+.085*(hash(floor(tex*2450.))-.5);
  } else if(piece==1) {
    if(sampleColor.a<.5) discard;
    float l=dot(sampleColor.rgb,vec3(.299,.587,.114));
    base=mix(iris*(l*2.1+.05),sampleColor.rgb, smoothstep(.44,.67,l));
    base*=.91;
    visibility=.85;
    gloss=.27;
    if(photo.z>.001 && likeness>.001) {
      base=mix(base,photoColor(),photo.z*likeness);
      overlay=photo.z*likeness;
    }
  } else if(piece<=4) {
    if(!gl_FrontFacing) N=-N;
    float density=piece==2?1.38:1.04;
    alpha=sat(sampleColor.a*density);
    if(piece==4) alpha*=photo.z;
    float l=dot(sampleColor.rgb,vec3(.299,.587,.114));
    float bright=dot(hair,vec3(.33,.51,.16));
    float fibers=clamp(.25+.68*l/max(.024,tone),.22,1.9);
    base=hair*mix(fibers,.72*sqrt(fibers),smoothstep(.38,.84,bright));
    if(piece==4) base=mix(base,hair*(.76+.64*hash(floor(tex*1236.))),photo.x);
    if(piece==2) {base=hair*.74;alpha*=1.-likeness;}
    if(piece==3) {base=hair*.32;alpha*=1.-likeness;}
    if(alpha<.075) discard;
    visibility=.96;
    gloss=.067;
  } else if(piece==7) {
    base=sampleColor.rgb;
    if(shoes==2) base*=vec3(.21,.23,.27);
    gloss=.055;
  } else {
    base=piece==5 ? vec3(.092,.10,.118) : (sunglasses==1?vec3(.058,.093,.132):vec3(.62,.85,.98));
    gloss=.25;
    if(piece==6) alpha=sunglasses==1?.95:.105;
    if(!gl_FrontFacing) N=-N;
  }

  vec3 L=normalize(vec3(-.54,.81,.56));
  float diffuse=sat((dot(L,N)+.25)/1.25);
  float fill=sat(dot(N,normalize(vec3(.63,.28,.59))));
  float rim=pow(sat(dot(normalize(vec3(.86,.43,-.29)),N)),3.);
  float shine=pow(sat(dot(normalize(vec3(-.33,.46,.91)),N)),piece==1?98.:34.);
  float edge=pow(1.-abs(N.z),3.);
  vec3 light=vec3(.32,.33,.365)+vec3(.642,.61,.58)*diffuse+.174*fill;
  light+=max(0.,N.y)*.055+max(0.,-N.y)*vec3(.092,.069,.061);
  light*=.40+.60*visibility;
  light=mix(light,vec3(.924)+.55*(light-vec3(.91)),bodyCoverage);
  light=mix(light,vec3(.94),overlay*(piece==1 ? .65 : .34));
  if(piece==0 && dressed<.02) {
    float dark=1.-smoothstep(.26,.64,dot(skin,vec3(.3,.55,.15)));
    light+=dark*.092*diffuse;
    gloss+=dark*.038;
  }
  vec3 rendered=base*light+gloss*(shine+.20*edge)*visibility;
  rendered+=vec3(.18,.21,.25)*rim*(.6+.4*visibility);
  rendered+=vec3(.095,.12,.17)*edge*max(0.,.67+N.y);
  if(piece==4) rendered+=.04*pow(sat(N.y*.95+N.z*.42),12.);
  if(piece==6) rendered+=vec3(.12,.17,.22)*smoothstep(.12,.42,N.x+.42*N.y);
  if(piece==0 && mapOpacity>0. && p.y<.89) {
    float relative=dot(base,vec3(.29,.57,.14))/max(.12,dot(skin,vec3(.29,.57,.14)));
    rendered=trainingColor(rendered,relative,dressed,light);
  }
  color=vec4(clamp(rendered,0.,1.),alpha);
}`;
