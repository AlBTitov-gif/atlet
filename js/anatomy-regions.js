// Проекции отдельных мышц на существующую фигуру 480×800.
// Контуры ограничиваются исходными альфа-масками; парные мышцы
// получают непересекающиеся участки вместо общего цвета всей конечности.
const splitContours = {
  0: {
    arms: [[140,0],[340,0],[340,190],[346,220],[366,250],[380,279],[100,279],[114,250],[134,220],[140,190]],
  },
  45: {
    arms: [[160,0],[332,0],[332,190],[335,220],[352,250],[363,280],[136,280],[147,250],[164,220],[172,190]],
    legs: [[0,0],[313,0],[313,430],[313,470],[305,520],[293,566],[0,566]],
  },
  90: {
    arms: [[0,0],[260,0],[260,180],[263,205],[263,228],[257,253],[243,280],[0,280]],
    legs: [[0,0],[252,0],[252,427],[260,465],[265,500],[260,540],[250,570],[0,570]],
  },
  135: {
    arms: [[0,0],[177,0],[177,180],[165,205],[148,238],[132,269],[0,269]],
    legs: [[0,0],[184,0],[184,427],[195,475],[194,520],[183,571],[0,571]],
  },
};

export const MASK_PRIORITY = ['shoulders', 'arms_lo', 'arms_up', 'chest', 'back', 'core', 'glutes', 'legs_up', 'legs_lo'];

// Standalone files have an opaque origin in some browsers. Embed the classic
// view as well, so switching from the 3D figure never needs a local web server.
export function anatomyImage(name) {
  const inline=typeof document==='undefined'?null:document.getElementById('character-asset-'+name);
  return inline?.textContent?'data:image/webp;base64,'+inline.textContent:'assets/anatomy/'+name;
}

export function muscleMaskStyle(angle, layer) {
  const n = String(angle).padStart(3, '0');
  const previous = MASK_PRIORITY.slice(0, MASK_PRIORITY.indexOf(layer.mask));
  const images = [layer.mask, ...previous].map(mask => `var(--anatomy-${n}-${mask},url(assets/anatomy/${n}-${mask}.png))`).join(',');
  const standard = previous.length ? ['subtract', ...previous.map(() => 'add')].join(',') : 'add';
  const webkit = previous.length ? ['source-out', ...previous.map(() => 'source-over')].join(',') : 'source-over';
  return `-webkit-mask-image:${images};-webkit-mask-composite:${webkit};mask-image:${images};mask-composite:${standard};`;
}

export function muscleLayers(angle) {
  const mirrored = angle > 180;
  const sourceAngle = mirrored ? 360 - angle : angle;
  const contours = splitContours[sourceAngle] || {};
  const project = points => points?.map(([x, y]) => [mirrored ? 480 - x : x, y]);
  const layers = [
    { muscle: 'chest', mask: 'chest' }, { muscle: 'back', mask: 'back' },
    { muscle: 'shoulders', mask: 'shoulders' }, { muscle: 'forearms', mask: 'arms_lo' },
    { muscle: 'core', mask: 'core' }, { muscle: 'glutes', mask: 'glutes' },
    { muscle: 'calves', mask: 'legs_lo' },
  ];
  if (sourceAngle === 180) layers.push({ muscle: 'triceps', mask: 'arms_up' }, { muscle: 'hamstrings', mask: 'legs_up' });
  else {
    const arms = project(contours.arms);
    layers.push({ muscle: 'biceps', mask: 'arms_up', contour: arms }, { muscle: 'triceps', mask: 'arms_up', contour: arms, inverse: true });
    if (sourceAngle === 0) layers.push({ muscle: 'quads', mask: 'legs_up' });
    else {
      const legs = project(contours.legs);
      layers.push({ muscle: 'quads', mask: 'legs_up', contour: legs }, { muscle: 'hamstrings', mask: 'legs_up', contour: legs, inverse: true });
    }
  }
  return layers;
}

export function muscleClipPath(layer) {
  if (!layer.contour) return '';
  const contour = layer.contour.map(([x, y], i) => `${i ? 'L' : 'M'}${(x / 480).toFixed(6)},${(y / 800).toFixed(6)}`).join(' ') + ' Z';
  return (layer.inverse ? 'M0,0 H1 V1 H0 Z ' : '') + contour;
}
