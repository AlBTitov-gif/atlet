import { faceMaterial } from './face-material.js';
import { athleteVertex, athleteFragment } from './materials.js';
import { vertexFloats, studioPalette } from './palette.js';
import { drawSoftwareAthlete } from './studio-cpu.js';
import { surfaceNormals } from './sculpt.js';

export function meshBuffers(mesh, positions, local=null, visibility=null, photo=null,zones=null,detail=null,natural=null) {
  const count=mesh.vertex.length;
  const attributes=new Float32Array(count*vertexFloats);
  const normal=surfaceNormals(positions,mesh);
  for (let i=0,base=0; i<count; i++,base+=vertexFloats) {
    const index=mesh.vertex[i], p=index*3, t=index*4;
    for(let j=0;j<3;j++) {
      attributes[base+j]=positions[p+j];
      attributes[base+3+j]=normal[p+j];
      attributes[base+16+j]=photo?photo[p+j]:0;
      attributes[base+19+j]=detail?detail[p+j]:0;
      attributes[base+22+j]=natural?natural[p+j]:0;
    }
    attributes[base+6]=mesh.uv[i*2]/65535;
    attributes[base+7]=mesh.uv[i*2+1]/65535;
    if(local) {
      for(let j=0;j<4;j++) attributes[base+8+j]=local[t+j];
      attributes[base+12]=mesh.parts[t]/255;
      attributes[base+13]=zones[p];
      attributes[base+25]=zones[p+1];
      attributes[base+15]=zones[p+2];
    }
    attributes[base+14]=visibility?visibility[index]/255:1;
  }
  return {attributes,indices:mesh.tri};
}

// One offscreen GL context serves the profile, editor and muscle map. DOM views
// hold a 2D copy. Navigating away cannot exhaust the browser's context limit.
function createStudioGL() {
  const source=document.createElement('canvas');
  const gl=source.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true,powerPreference:'low-power'});
  if(!gl) return null;
  const program=gl.createProgram();
  function attach(type,code) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,code);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER,athleteVertex);
  attach(gl.FRAGMENT_SHADER,athleteFragment);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const uniforms=new Map();
  function uniform(name) {
    if(!uniforms.has(name)) uniforms.set(name,gl.getUniformLocation(program,name));
    return uniforms.get(name);
  }
  const active=new Map(),reference=new Map(),textures=new Map();
  // A turn changes the camera but not the mesh. Keep one vertex buffer for
  // each side while comparing, so the two meshes never evict one another.
  function bindGeometry(piece, mesh, frozen) {
    const slots=frozen?reference:active;
    let slot=slots.get(piece);
    if (!slot) {
      slot={vao:gl.createVertexArray(),vertex:gl.createBuffer(),element:gl.createBuffer()};
      slots.set(piece,slot);
      gl.bindVertexArray(slot.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,slot.vertex);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,slot.element);
      let offset=0;
      [3,3,2,4,4,3,3,3,1].forEach((size,i)=>{
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i,size,gl.FLOAT,false,vertexFloats*4,offset);
        offset+=size*4;
      });
    }
    gl.bindVertexArray(slot.vao);
    if(slot.attributes!==mesh.attributes) {
      gl.bindBuffer(gl.ARRAY_BUFFER,slot.vertex);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.attributes,gl.DYNAMIC_DRAW);
      slot.attributes=mesh.attributes;
    }
    if(slot.indices!==mesh.indices) {
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
      slot.indices=mesh.indices;
    }
  }

  // In a pair most images are shared. Allocate a second texture only if
  // the two images really differ. Slot zero is always the last image used.
  let comparing=false;
  function texture(unit,slot,image) {
    gl.activeTexture(gl.TEXTURE0+unit);
    let pool=textures.get(slot);
    if(!pool) {
      pool=[{id:gl.createTexture()}];
      textures.set(slot,pool);
    } else if(comparing && pool[0].source!==image) {
      if(!pool[1]) pool[1]={id:gl.createTexture()};
      const last=pool[0];
      pool[0]=pool[1];
      pool[1]=last;
    }
    const tex=pool[0];
    gl.bindTexture(gl.TEXTURE_2D,tex.id);
    if(tex.source===image) return;
    if(image) gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    tex.source=image;
  }
  function endComparison() {
    if(!comparing) return;
    comparing=false;
    for(const pool of textures.values()) {
      if(pool.length>1) gl.deleteTexture(pool.pop().id);
    }
    for(const slot of reference.values()) {
      gl.deleteVertexArray(slot.vao);
      gl.deleteBuffer(slot.vertex);
      gl.deleteBuffer(slot.element);
    }
    reference.clear();
  }
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.uniform1i(uniform('material'),0);
  gl.uniform1i(uniform('portrait'),1);
  gl.uniform1i(uniform('bodyDetail'),2);
  gl.uniform1i(uniform('moustache'),3);
  gl.uniform1i(uniform('naturalSkin'),4);
  gl.clearColor(0,0,0,0);
  const lost=()=>gl.isContextLost();
  source.addEventListener('webglcontextlost',e=>e.preventDefault());

  function draw(target, scene, view) {
    if(view.paired) comparing=true;
    else endComparison();
    const w=target.width,h=target.height;
    if (source.width!==w || source.height!==h) {source.width=w;source.height=h;}
    gl.viewport(0,0,w,h);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const {parts,face}=scene;
    gl.uniform4f(uniform('camera'),view.center,2/view.span,2*h/(w*view.span),view.pan||0);
    const angle=-view.angle*Math.PI/180;
    gl.uniform2f(uniform('rotation'),Math.cos(angle),Math.sin(angle));
    gl.uniform1f(uniform('pivot'),view.pivot);
    const palette=studioPalette(scene,view);
    for(const key of ['female','tone','definition','hem','likeness']) gl.uniform1f(uniform(key),palette[key]);
    for(const key of ['kit','beard','sunglasses','eyeTint','shoes']) gl.uniform1i(uniform(key),palette[key]);
    for(const key of ['leftIris','rightIris','skin','hair','iris','shirt','shortsColor']) {
      gl.uniform3fv(uniform(key),palette[key]);
    }
    gl.uniform1f(uniform('mapOpacity'),view.heat?1:0);
    if(palette.heat) gl.uniform4fv(uniform('loads[0]'),palette.heat);
    texture(1,8,face?.image||null);
    texture(2,9,scene.detail);
    texture(3,10,scene.facialHair);
    texture(4,11,scene.natural);
    for(const part of parts) {
      const {piece,mesh,image}=part;
      if(piece>=2 && piece<=4) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      else gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      bindGeometry(piece,mesh,view.reference);
      texture(0,piece,image);
      gl.uniform1i(uniform('piece'),piece);
      if(piece===6) {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      }
      gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);
      if(piece===6) gl.disable(gl.BLEND);
    }
    const ctx=target.getContext('2d');
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(source,0,0);
  }
  return {draw,lost,endComparison};
}

let studioGL;
export function releaseComparison() {
  studioGL?.endComparison();
}

export function drawAthlete(target, scene, view) {
  if(scene.face && scene.amount>0) {
    const image=faceMaterial(scene.face,scene.c.skin);
    scene={...scene,face:{...scene.face,image}};
  }
  if(studioGL!==null) {
    try {
      if(!studioGL || studioGL.lost()) studioGL=createStudioGL();
      if(studioGL) {
        studioGL.draw(target,scene,view);
        target.dataset.renderer='webgl';
        return true;
      }
    } catch {
      // A context can be disabled or lost when other apps need GPU memory.
      studioGL=null;
    }
  }
  drawSoftwareAthlete(target,scene,view);
  target.dataset.renderer='canvas';
  return true;
}
