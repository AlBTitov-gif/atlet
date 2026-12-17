// Compact, allow-listed style choices for the eight original plates.
export const originalTones={
  skin:{light:['Светлый','#dfbca7'],source:['Исходный','#bd9780'],gold:['Золотистый','#c78f63'],
    tan:['Смуглый','#a16e50'],brown:['Коричневый','#7e5139'],deep:['Тёмный','#673f2e']},
  hair:{black:['Чёрные','#201e20'],source:['Исходные','#382d27'],chestnut:['Каштановые','#543323'],
    copper:['Рыжие','#84452b'],wheat:['Русые','#8d7355'],ash:['Седые','#818081']},
  shorts:{black:['Чёрные','#26282e'],source:['Исходные','#575659'],navy:['Тёмно-синие','#273b5d'],
    blue:['Синие','#225c98'],green:['Зелёные','#2c625b'],wine:['Бордовые','#782d40'],
    ruby:['Красные','#ae3142'],ice:['Светлые','#b4b7b8']}
};

export const originalStyles={
  style:{source:'Классика',crew:'Бокс',waves:'Зачёс',curls:'Кудри'},
  beard:{source:'Без бороды',stubble:'Щетина',trim:'Борода'},
  glasses:{source:'Без очков',clear:'Оправа',sun:'Тёмные',sport:'Спорт'},
  hat:{source:'Без убора',cap:'Кепка',band:'Повязка'}
};
export const originalFabric={
  source:['Графит','#383f4b'],navy:['Синий','#294b7c'],pine:['Зелёный','#286258'],
  ruby:['Красный','#ab3043'],sand:['Песочный','#b6956e'],ice:['Белый','#c9cbd0']
};
const styleChoices={...originalTones,...originalStyles,fabric:originalFabric};

export function originalLook(raw) {
  if(!raw || typeof raw!=='object' || Array.isArray(raw)) return undefined;
  const look={};
  for(const [part,choices] of Object.entries(styleChoices)) {
    const name=Object.hasOwn(raw,part)?raw[part]:undefined;
    if(typeof name==='string' && name!=='source' && Object.hasOwn(choices,name)) look[part]=name;
  }
  return Object.keys(look).length?look:undefined;
}

// Older drafts may contain body presets or a link to the diary.
// Only the cosmetic choices belong to this fixed male model.
export function originalSettings(raw) {
  const look=originalLook(raw?.look);
  return look?{model:'m',look}:{model:'m'};
}
