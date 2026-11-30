/** Навешивает плавное вращение: перетаскивание, кнопки, точки */
export function mountAnatomy360(root = document) {
  const fig = root.querySelector('.f360');
  if (!fig) return;
  const frames = [...fig.querySelectorAll('.f360-frame')];
  const dots = [...fig.querySelectorAll('.f360__dot')];
  const badge = fig.querySelector('[data-badge]');
  const stage = fig.querySelector('[data-stage]');
  const N = frames.length;

  let pos = 0; // непрерывная позиция 0..N
  let raf = 0;
  let target = null;

  const normalize = (v) => ((v % N) + N) % N;

  const paint = () => {
    const p = normalize(pos);
    const i0 = Math.floor(p);
    const i1 = (i0 + 1) % N;
    const f = p - i0;
    frames.forEach((fr, i) => {
      let o = 0;
      if (i === i0) o = 1 - f;
      else if (i === i1) o = f;
      // плавность: два кадра одновременно, но без «двойника» при остановке
      fr.style.opacity = o < 0.02 ? '0' : String(o);
      fr.style.zIndex = o > 0.5 ? '2' : '1';
    });
    const near = Math.round(p) % N;
    dots.forEach((d, i) => d.classList.toggle('is-on', i === near));
    const angle = Number(frames[near].dataset.frame);
    if (badge) badge.textContent = VIEW_NAME[angle] || '';
    fig.dataset.angle = String(angle);
  };

  const stopAnim = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    target = null;
  };

  const animateTo = (next, duration = 320) => {
    stopAnim();
    const start = pos;
    let delta = normalize(next) - normalize(start);
    if (delta > N / 2) delta -= N;
    if (delta < -N / 2) delta += N;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / duration);
      const e = 1 - Math.pow(1 - k, 3); // easeOutCubic
      pos = start + delta * e;
      paint();
      if (k < 1) raf = requestAnimationFrame(step);
      else {
        pos = normalize(start + delta);
        paint();
        raf = 0;
      }
    };
    raf = requestAnimationFrame(step);
  };

  const show = (index) => animateTo(index);

  for (const b of fig.querySelectorAll('[data-goto]')) {
    b.addEventListener('click', () => show(Number(b.dataset.goto)));
  }
  for (const b of fig.querySelectorAll('[data-dir]')) {
    b.addEventListener('click', () => show(Math.round(pos) + Number(b.dataset.dir)));
  }

  // перетаскивание: непрерывный поворот
  let dragging = false;
  let lastX = 0;
  let lastT = 0;
  let vel = 0;

  stage.addEventListener('pointerdown', (e) => {
    stopAnim();
    dragging = true;
    lastX = e.clientX;
    lastT = performance.now();
    vel = 0;
    stage.style.cursor = 'grabbing';
    stage.setPointerCapture?.(e.pointerId);
  });

  stage.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const now = performance.now();
    const dx = e.clientX - lastX;
    const dt = Math.max(16, now - lastT);
    lastX = e.clientX;
    lastT = now;
    const width = stage.clientWidth || 320;
    const dPos = (-dx / width) * 2.4; // чувствительность
    pos = normalize(pos + dPos);
    vel = dPos / (dt / 1000);
    paint();
  });

  const finish = () => {
    if (!dragging) return;
    dragging = false;
    stage.style.cursor = '';
    // инерция: катим дальше по направлению жеста
    let next = pos + vel * 0.12;
    animateTo(Math.round(normalize(next)), 300);
  };

  stage.addEventListener('pointerup', finish);
  stage.addEventListener('pointercancel', finish);
  stage.addEventListener('pointerleave', () => {
    if (dragging) finish();
  });

  // колесо мыши на десктопе
  stage.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
      e.preventDefault();
      stopAnim();
      pos = normalize(pos + (e.deltaX > 0 ? 0.12 : -0.12));
      paint();
      clearTimeout(stage._wt);
      stage._wt = setTimeout(() => animateTo(Math.round(pos), 260), 120);
    },
    { passive: false }
  );

  paint();

  // предзагрузка кадров
  for (const f of frames) {
    const img = f.querySelector('img');
    if (img && !img.complete) img.loading = 'eager';
  }
}
