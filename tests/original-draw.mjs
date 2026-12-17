import assert from 'node:assert/strict';
import { drawOriginal } from '../js/character/original-canvas.js';
import { originalSettings } from '../js/character/original-sizes.js';
import { figureMeasurements } from '../js/character.js';

// Delay the synthetic images independently. A slow direction must never
// overwrite the most recent choice or reappear after an edit.
const pending=new Map();
globalThis.Image=class {
  decode() {
    const ready=Promise.withResolvers();
    pending.set(Number(this.src.match(/(\d{3})-body/)[1]),ready);
    return ready.promise;
  }
};
globalThis.ImageData=class {
  constructor(data) { this.data=data; }
};
function surface() {
  const ctx={
    drawImage(image) {this.frame=image;},
    putImageData(view) {this.frame=view;},
    getImageData() {return {data:new Uint8ClampedArray(480*800*4).fill(165)};}
  };
  return {dataset:{},getContext:()=>ctx};
}
globalThis.document={createElement:surface,getElementById:()=>null};

const canvas=surface(),base=originalSettings();
const draw=(frame,settings=base,target=canvas)=>drawOriginal(target,figureMeasurements(settings),settings,frame);
const first=draw(0),later=draw(1);
pending.get(45).resolve();
assert.equal(await later,true);
pending.get(0).resolve();
assert.equal(await first,false);
assert.equal(canvas.dataset.originalView,'45');
assert.match(canvas.getContext().frame.src,/045-body/);
assert.equal(await draw(0),true);
assert.equal(canvas.dataset.originalView,'0');
assert.equal(canvas.width,480);
assert.equal(canvas.height,800);
const full=originalSettings({build:'full'});
const pendingBeforeEdit=draw(2);
await draw(0,full);
const image=canvas.getContext().frame;
assert.ok(image instanceof ImageData);
pending.get(90).resolve();
assert.equal(await pendingBeforeEdit,false);
assert.equal(canvas.getContext().frame,image);
await draw(1,full);
await drawOriginal(canvas,{...figureMeasurements(full)},full,0);
assert.equal(canvas.getContext().frame,image,'reuse a completed frame of the same size');
await draw(0,{...full,definition:100});
assert.notEqual(canvas.getContext().frame,image,'changing relief invalidates the last frame');
const tinted={...base,look:{skin:'deep',shorts:'blue'}};
await draw(0,tinted);
const colored=canvas.getContext().frame;
assert.ok(colored instanceof ImageData);
await draw(0,{...tinted,look:{shorts:'blue',skin:'deep'}});
assert.equal(canvas.getContext().frame,colored);
await draw(0,base);
assert.match(canvas.getContext().frame.src,/000-body/);
const failed=draw(3);
pending.get(135).reject(new Error('decode failed'));
await assert.rejects(failed,/decode failed/);
const retry=draw(3);
pending.get(135).resolve();
assert.equal(await retry,true);
const stale=draw(4);
const reference=surface();
await Promise.all([draw(0,base,reference),draw(1)]);
pending.get(180).reject(new Error('superseded'));
assert.equal(await stale,false);
assert.equal(canvas.dataset.originalView,'45');
assert.equal(reference.dataset.originalView,'0');
console.log('PASS: independent eight-view canvases, repeated rotations, stale decodes and retry');
