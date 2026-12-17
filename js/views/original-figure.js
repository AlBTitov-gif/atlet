import { state,save } from '../store.js';
import { sheet,refresh,toast } from '../ui.js';
import { characterSettings,figureMeasurements } from '../character.js';
import { ownerMeasurements } from '../character/viewer.js';
import { mountOriginalEditor } from '../character/original-editor.js';

export function malePlateAvailable() {
  const {character,gender}=state.settings;
  return (character?.model||gender)!=='f';
}

export function savedOriginal() {
  if(!malePlateAvailable()) return null;
  const saved=state.settings.originalMale || {source:'free',build:'fit'};
  const c=characterSettings({...saved,model:'m'});
  // No overrides: use the very same eight plates and CSS masks as before
  // customisation, without waiting for any geometry or canvas work.
  const native=c.source==='free' && c.build==='fit' && c.definition==null && !Object.keys(c.dimensions).length;
  return {c,native,sizes:figureMeasurements(c,c.source==='profile'?ownerMeasurements():{})};
}

export function openOriginalMale(load) {
  if(!malePlateAvailable() || document.getElementById('original-male-editor')) return;
  const modal=sheet({title:'Мужская фигура',body:'<div data-original-editor></div>',id:'original-male-editor'});
  const apply=document.createElement('button');
  apply.type='button';
  apply.className='oc-apply';
  apply.dataset.apply='';
  apply.textContent='Сохранить';
  modal.el.querySelector('.sheet__close').before(apply);
  mountOriginalEditor(modal.el.querySelector('[data-original-editor]'),{
    apply,
    profile:ownerMeasurements(),saved:state.settings.originalMale,load,
    save(value) {
      const previous=state.settings;
      state.settings={...previous,originalMale:characterSettings(value)};
      if(!save({immediate:true})) {
        state.settings=previous;
        toast('Не удалось сохранить фигуру. Освободите место на устройстве.');
        return;
      }
      modal.close();
      refresh();
      toast('Фигура сохранена для карты мышц');
    },
  });
}
