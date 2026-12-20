import { state,save } from '../store.js';
import { sheet,refresh,toast } from '../ui.js';
import { originalSettings } from '../character/original-look.js';
import { mountOriginalEditor } from '../character/original-editor.js';

// Choosing an appearance never changes personal details, measurements
// or the other character's saved look. Keep the older 3D drafts intact.
export function savedOriginal() {
  const s=state.settings;
  if(s.useOriginalMale===true || s.figureMode==='male')return originalSettings(s.originalMale);
  if(s.figureMode==='studio' && s.character?.model==='f')return null;
  if(s.figureMode==='female' || (s.character?.model||s.gender)==='f')
    return originalSettings(s.originalFemale,'f');
  return originalSettings(s.originalMale);
}

export function openOriginalEditor(model,load) {
  if(document.querySelector('[data-original-editor]'))return;
  const female=model==='f';
  const slot=female?'originalFemale':'originalMale';
  const modal=sheet({title:female?'Женский персонаж':'Внешность',closeOnMask:false,
    body:'<div data-original-editor></div>',id:female?'original-female-editor':'original-male-editor'});
  const apply=document.createElement('button');
  apply.type='button';
  apply.className='oc-apply';
  apply.dataset.apply='';
  apply.textContent='Сохранить';
  modal.el.querySelector('.sheet__close').before(apply);
  mountOriginalEditor(modal.el.querySelector('[data-original-editor]'),{
    apply,
    model,saved:state.settings[slot],load,
    save(value) {
      const previous=state.settings;
      state.settings={...previous,[slot]:originalSettings(value,model),useOriginalMale:!female,
        figureMode:female?'female':'male'};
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
