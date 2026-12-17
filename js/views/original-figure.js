import { state,save } from '../store.js';
import { sheet,refresh,toast } from '../ui.js';
import { figureHistoryDates,figureMeasurements } from '../character.js';
import { isoDate } from '../utils.js';
import { originalSettings } from '../character/original-sizes.js';
import { ownerMeasurements } from '../character/viewer.js';
import { mountOriginalEditor } from '../character/original-editor.js';

export function malePlateAvailable() {
  const {character,gender}=state.settings;
  return (character?.model||gender)!=='f';
}

export function savedOriginal() {
  if(!malePlateAvailable()) return null;
  const saved=state.settings.originalMale || {source:'free',build:'fit'};
  const c=originalSettings(saved);
  // The untouched build uses the same eight plates and heat boundaries
  // as the editor. Saving this preset must not change its appearance.
  return {c,sizes:figureMeasurements(c,c.source==='profile'?ownerMeasurements():{})};
}

export function openOriginalMale(load) {
  if(!malePlateAvailable() || document.getElementById('original-male-editor')) return;
  const modal=sheet({title:'Мужская фигура',closeOnMask:false,body:'<div data-original-editor></div>',id:'original-male-editor'});
  const apply=document.createElement('button');
  apply.type='button';
  apply.className='oc-apply';
  apply.dataset.apply='';
  apply.textContent='Сохранить';
  modal.el.querySelector('.sheet__close').before(apply);
  const today=isoDate();
  mountOriginalEditor(modal.el.querySelector('[data-original-editor]'),{
    apply,
    profile:ownerMeasurements(today),saved:state.settings.originalMale,load,
    dates:figureHistoryDates(state.settings,state.measurements,today),atDay:ownerMeasurements,
    save(value) {
      const previous=state.settings;
      state.settings={...previous,originalMale:originalSettings(value)};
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
