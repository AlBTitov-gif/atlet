import { characterSettings,characterOptions,characterColors,faceStyle,resolvedCharacter,figureMeasurements,bodyComposition } from '../character.js';
import { state,save,releaseUnusedPortrait } from '../store.js';
import { storedPortrait,storePhotos } from '../photos.js';
import { uid } from '../utils.js';

const slots={profile:'portrait',free:'freePortrait'};
function newLook(source) {
  return characterSettings({source,autoBuild:source==='profile',followWeight:source==='free'},source==='profile'?state.settings.gender:'m');
}

export function randomLook(current,hasPortrait=false,random=Math.random) {
  function pick(list) {return list[Math.floor(random()*list.length)];}
  const look=characterSettings(current);
  look.autoBuild=false;
  look.followWeight=false;
  for(const key of ['hair','faceType','glasses','kit','bottoms','build','shoes']) {
    look[key]=pick(Object.keys(characterOptions[key]));
  }
  for(const key of ['shirt','shorts','eyes','hairColor']) look[key]=pick(characterColors[key]);
  look.beard=look.model==='m'?pick(Object.keys(characterOptions.beard)):'none';
  if(!look.usePortrait || !hasPortrait) {
    look.skin=faceStyle(look.model,look.faceType)?.tone || pick(characterColors.skin);
  }
  return look;
}

// Each mode owns an independent draft and edit history. Portrait pixels stay
// in memory until Save. Cancelling leaves both persistent profiles untouched.
export function characterSession() {
  const active=state.settings.character;
  const original={};
  const drafts={};
  for(const [source,slot] of Object.entries(slots)) {
    const saved=[active,state.settings.altCharacter].find(c=>c?.source===source);
    const c=saved?characterSettings(saved):newLook(source);
    const record=storedPortrait(state[slot]);
    original[source]=record;
    drafts[source]={c,record,clear:false,past:[],future:[]};
  }
  function snapshot(draft) {
    return {c:characterSettings(draft.c),record:draft.record,clear:draft.clear};
  }
  function remember(draft) {
    draft.past.push(snapshot(draft));
    if(draft.past.length>32) draft.past.shift();
    draft.future.length=0;
  }
  function travel(draft,back) {
    const from=back?draft.past:draft.future, to=back?draft.future:draft.past;
    if(!from.length) return;
    to.push(snapshot(draft));
    Object.assign(draft,from.pop());
  }
  async function commit(source,stillOpen=()=>true) {
    const old={},next={},images=[],changed=[];
    for(const [key,slot] of Object.entries(slots)) {
      const {record,clear}=drafts[key];
      old[slot]=next[slot]=state[slot];
      if(record && record!==original[key]) {
        images.push({id:uid('face_'),data:record.data,fit:record.fit});
        changed.push(slot);
      } else if(clear) next[slot]=null;
    }
    const metadata=await storePhotos(images);
    changed.forEach((slot,i)=>{next[slot]=metadata[i];});
    let success=false;
    try {
      if(!stillOpen()) return false;
      const previous=state.settings;
      Object.assign(state,next);
      const alternate=source==='profile'?'free':'profile';
      state.settings={...previous,character:characterSettings(drafts[source].c),
        altCharacter:characterSettings(drafts[alternate].c),classicMap:false,useOriginalMale:false,figureMode:'studio'};
      success=save({immediate:true});
      if(!success) Object.assign(state,old,{settings:previous});
      return success;
    } finally {
      for(const slot of Object.values(slots)) {
        if(old[slot]===next[slot]) continue;
        releaseUnusedPortrait(success?old[slot]:next[slot]).catch(()=>{});
      }
    }
  }
  // An explicit one-off copy is a snapshot. The free face, portrait and
  // accessories remain independent. Later diary updates cannot affect it.
  function copyBuild(profile) {
    const c=resolvedCharacter(drafts.profile.c,profile);
    const sizes=figureMeasurements(c,profile);
    const {muscularity,bellyCurve,definition}=bodyComposition(c,sizes);
    remember(drafts.free);
    drafts.free.c=characterSettings({...drafts.free.c,model:c.model,build:c.build,
      muscularity,bellyCurve,definition,dimensions:sizes,linked:Object.keys(sizes),
      estimated:Object.keys(sizes).filter(key=>!profile.values?.[key]),followWeight:false});
  }
  // The left side of a free comparison belongs to this editor session only.
  // Restoring it is itself undoable, even after changing several controls.
  function captureFree() {
    return snapshot(drafts.free);
  }
  function restoreFree(reference) {
    if(reference?.c?.source!=='free') return;
    remember(drafts.free);
    Object.assign(drafts.free,snapshot(reference));
  }
  return {drafts,remember,travel,commit,copyBuild,captureFree,restoreFree,
    active:active?.source==='free'?'free':'profile'};
}
