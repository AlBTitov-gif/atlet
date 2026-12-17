import assert from 'node:assert/strict';
import { chooseFaces,chooseFace } from '../js/character/portrait.js';
import { movePortrait } from '../js/character/crop.js';

const boxes=new Float32Array(896*16), scores=new Float32Array(896);
const frame={x:500,y:500,side:1000,angle:0};
function detect(index,x,y,size,angle,score) {
  const a=index>>1, i=index*16;
  boxes[i]=(x-(a%16+.5)/16)*128;
  boxes[i+1]=(y-((a>>4)+.5)/16)*128;
  boxes[i+2]=size*128;
  boxes[i+6]=Math.cos(angle);
  boxes[i+7]=Math.sin(angle);
  scores[index]=score;
}
assert.deepEqual(chooseFaces(boxes,scores,frame),[]);
detect(7,.23,.45,.29,Math.PI-.014,4);
detect(8,.25,.48,.31,-Math.PI+.009,3.6);
detect(9,.78,.62,.24,.25,3.7);
detect(10,.76,.62,.24,.27,3.4);
detect(11,.48,.62,.03,0,1);
detect(12,.47,.48,.32,0,NaN);
const people=chooseFaces(boxes,scores,frame);
assert.equal(people.length,2);
assert.deepEqual(chooseFace(boxes,scores,frame),people[0]);
assert.ok(Math.abs(people[0].x-240)<2);
assert.ok(Math.abs(people[0].angle)>3.1);
assert.ok(Math.abs(people[1].x-770)<2);
assert.ok(Math.abs(people[1].angle-.26)<.005);
const rotated=chooseFaces(boxes,scores,{...frame,angle:Math.PI/2});
assert.ok(Math.abs(people[0].x-rotated[0].y)<1e-5);
assert.ok(Math.abs(people[0].y+rotated[0].x-1000)<1e-5);

const p={x:0,y:0,distance:1,angle:0};
const change=(a,b,source=frame)=>movePortrait(source,a,b,1000,1000);
assert.equal(change(p,{...p,x:.11}).x,390);
assert.equal(change(p,{...p,x:.11},{...frame,mirror:true}).x,610);
assert.equal(change(p,{...p,distance:2}).side,500);
assert.equal(change(p,{...p,distance:1000}).side,50);
assert.equal(change(p,{...p,y:-1.23}).y,1000);
const old={x:-.15,y:.2,distance:.21,angle:2.2};
const next={x:.12,y:.02,distance:.37,angle:-2.9};
for(const mirror of [true,false]) {
  const from={...frame,mirror,angle:.49};
  const to=change(old,next,from);
  const result=change(next,old,to);
  for(const key of ['x','y','side','angle']) assert.ok(Math.abs(from[key]-result[key])<1e-6,key);
}
console.log('PASS: grouping face proposals, rotation, anchored pinch and mirrored portrait controls');
