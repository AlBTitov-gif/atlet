// Сохраняем только известные параметры. В том числе при загрузке из резервной копии.
export const characterOptions = {
  model: { m: 'Мужчина', f: 'Девушка' },
  build: { slim: 'Стройное', regular: 'Среднее', fit: 'Атлетичное', broad: 'Крупное' },
  hair: { crop: 'Короткая', wave: 'Волны', bob: 'Каре', bun: 'Пучок', long: 'Длинная', curls: 'Кудри', shaved: 'Без волос' },
  beard: { none: 'Нет', stubble: 'Щетина', full: 'Борода' },
  glasses: { none: 'Нет', clear: 'Очки', dark: 'Тёмные' },
  kit: { tank: 'Майка', tee: 'Футболка', stripe: 'Полоса' },
};
export const characterColors = {
  skin: ['#ffdec6','#f3be97','#d99668','#b87751','#935539','#653a2b','#432821'],
  hairColor: ['#201d26','#503028','#995331','#d8a863','#e6d8b7','#9495a1','#b74e70'],
  eyes: ['#382421','#8c5838','#809652','#38756c','#477baf','#6f7784','#7866a7'],
  shirt: ['#c6f24a','#20cbb9','#5194ff','#a37df7','#ff5864','#fc9d3e','#f1f3fc'],
};

export function characterSettings(raw, gender = 'm') {
  const model = raw?.model === 'm' || raw?.model === 'f' ? raw.model : gender === 'f' ? 'f' : 'm';
  const result = { model, build: 'fit', hair: model === 'f' ? 'bun' : 'wave',
    beard: 'none', glasses: 'none', kit: 'stripe', skin: '#d99668',
    hairColor: '#503028', eyes: '#38756c', shirt: '#c6f24a' };
  for (const [key, choices] of Object.entries(characterOptions)) {
    if (typeof raw?.[key] === 'string' && Object.hasOwn(choices, raw[key])) result[key] = raw[key];
  }
  for (const key of Object.keys(characterColors)) {
    if (typeof raw?.[key] === 'string' && /^#[\da-f]{6}$/i.test(raw[key])) result[key] = raw[key].toLowerCase();
  }
  return result;
}

// Пробы с обеих щёк и у макушки. Медиана подавляет блики и одиночные тёмные пиксели.
// Координаты в системе квадратного кадра с направляющими (320 × 320).
export function portraitColors(pixels) {
  function sample(points) {
    const channels = [[],[],[]];
    for (const [x,y] of points) {
      for (let j = y-8; j <= y+8; j++) for (let i = x-8; i <= x+8; i++) {
        const offset = (j*320+i)*4;
        if (pixels[offset+3] < 200) continue;
        channels.forEach((values, c) => values.push(pixels[offset+c]));
      }
    }
    if (!channels[0].length) return null;
    return '#' + channels.map(a => a.sort((a,b) => a-b)[Math.floor(a.length/2)].toString(16).padStart(2,'0')).join('');
  }
  return { skin: sample([[110,183],[210,183],[160,119]]), hairColor: sample([[130,62],[160,52],[190,62]]) };
}
