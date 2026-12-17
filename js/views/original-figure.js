import { state,save } from '../store.js';
import { sheet,refresh,toast } from '../ui.js';
import { originalSettings } from '../character/original-look.js';
import { mountOriginalEditor } from '../character/original-editor.js';

export function malePlateAvailable() {
  const {character,gender}=state.settings;
  return state.settings.useOriginalMale===true || (character?.model||gender)!=='f';
}

export function savedOriginal() {
  if(!malePlateAvailable()) return null;
  return originalSettings(state.settings.originalMale);
}

export function openOriginalMale(load) {
  if(document.getElementById('original-male-editor')) return;
  const modal=sheet({title:'Внешность',closeOnMask:false,body:'<div data-original-editor></div>',id:'original-male-editor'});
  const apply=document.createElement('button');
  apply.type='button';
  apply.className='oc-apply';
  apply.dataset.apply='';
  apply.textContent='Сохранить';
  modal.el.querySelector('.sheet__close').before(apply);
  mountOriginalEditor(modal.el.querySelector('[data-original-editor]'),{
    apply,
    saved:state.settings.originalMale,load,
    save(value) {
      const previous=state.settings;
      state.settings={...previous,originalMale:originalSettings(value),useOriginalMale:true};
      if(!save({immediate:true})) {
        state.settings=previous;
        toast('Не удалось сохранить образ. Освободите место на устройстве.');
        return;
      }
      modal.close();
      refresh();
      toast('Образ сохранён');
    },
  });
}
