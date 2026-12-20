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

export const womenStyles={
  style:{source:'Пучок',pixie:'Пикси',bob:'Каре',pony:'Хвост'},
  glasses:{source:'Без очков',oval:'Овальные',catEye:'Кошачий глаз',butterfly:'Бабочки'},
  earrings:{source:'Нет',pearl:'Жемчуг',hoops:'Кольца',drops:'Капли'},
  necklace:{source:'Нет',heart:'Сердце',crystal:'Кристалл',emerald:'Изумруд'}
};
const sportswear={...originalTones.shorts,source:['Графит','#5e5e6d'],
  plum:['Сливовый','#744060'],mint:['Мята','#65b6ad']};
export const womenTones={
  skin:originalTones.skin,hair:originalTones.hair,top:sportswear,shorts:sportswear,
  lips:{source:['Естественный','#b77a72'],rose:['Роза','#b65668'],berry:['Ягодный','#903652'],
    coral:['Коралловый','#ca5d50'],nude:['Бежевый','#a97964'],wine:['Вишня','#71243e']}
};
const womenChoices={...womenTones,...womenStyles};
const previousFrames={clear:'oval',sun:'butterfly',sport:'catEye'};

export function originalLook(raw,model='m') {
  if(!raw || typeof raw!=='object' || Array.isArray(raw)) return undefined;
  const look={};
  for(const [part,choices] of Object.entries(model==='f'?womenChoices:styleChoices)) {
    let name=Object.hasOwn(raw,part)?raw[part]:undefined;
    if(model==='f' && part==='glasses' && typeof name==='string' && Object.hasOwn(previousFrames,name))
      name=previousFrames[name];
    if(typeof name==='string' && name!=='source' && Object.hasOwn(choices,name)) look[part]=name;
  }
  return Object.keys(look).length?look:undefined;
}

// Older drafts may contain body presets or a link to the diary.
// Only the cosmetic choices belong to this fixed model.
export function originalSettings(raw,model='m') {
  const look=originalLook(raw?.look,model);
  return look?{model,look}:{model};
}
