import './js/main.js';
import { save } from './js/store.js';
import { ui } from './js/ui.js';
import { icon } from './js/icons.js';
import { stepsSeries } from './js/steps.js';
import { stepsTarget } from './js/analytics.js';
import { weekdayShort } from './js/utils.js';
import { restTimer } from './js/timer.js';
import { refreshCloudLabel } from './js/cloud-sync.js';

window.atletSave = () => { restTimer.save(); return save({ immediate: true }); };
const bar = document.querySelector('.tabbar');
bar.insertAdjacentHTML('afterbegin', '<div class="brand pc"><img src="icons/icon.svg" width="46" alt="">Атлет</div>');
bar.querySelector('[data-tab="programs"]').insertAdjacentHTML('afterend',
  '<button class="tabbar__item pc" data-action="go" data-view="exercises">' + icon('book',22) + 'Упражнения</button>');
bar.insertAdjacentHTML('beforeend', `<button class="pc tabbar__item pc-sync" data-action="cloud-sync">
  ${icon('bolt',22)}<span>Синхронизация<small data-cloud-status></small></span></button>`);

function stepsCard() {
  const week = stepsSeries(), goal = stepsTarget(), today = week.at(-1).steps;
  const max = Math.max(goal, ...week.map(d => d.steps));
  const n = value => value.toLocaleString('ru');
  return `<section class="pad pc-steps"><div class="card card--pad">
    <div class="row"><strong class="grow">Шаги сегодня</strong><button class="link" data-action="open-steps">Ввести шаги</button></div>
    <div class="row num" style="margin-top:8px"><b>${n(today)}</b><span class="muted">из ${n(goal)}</span>
    <span class="spacer"></span><strong style="color:var(--accent)">${Math.round(today*100/goal)}%</strong></div>
    <div class="pc-week">${week.map(d => `<button data-action="open-steps" data-date="${d.date}" title="${d.date} · ${n(d.steps)} шагов">
      <small>${n(d.steps)}</small><i style="height:${Math.max(3, d.steps/max*70)}px"></i>${weekdayShort(d.date)}</button>`).join('')}</div>
    </div></section>`;
}
const app = document.getElementById('app');
function updateLayout() {
  refreshCloudLabel();
  app.dataset.page = ui.view;
  bar.querySelector('[data-view="exercises"]').classList.toggle('is-active', ['exercises','exercise'].includes(ui.view));
  if (ui.view === 'today') {
    const view = app.querySelector('.view');
    if (!view || view.querySelector('.pc-steps')) return;
    const greeting = view.querySelector('.home-greet').closest('section');
    const workout = view.querySelector('[data-action="open-session"], [data-action="start-blank"]').closest('.pad');
    const goal = view.querySelector('.week-card').closest('.pad');
    const actions = view.querySelector('.quick-grid').closest('.pad');
    const recent = document.createElement('div');
    recent.className = 'pc-recent';
    for (const child of [...view.children]) {
      if (![greeting,workout,goal,actions].includes(child)) recent.append(child);
    }
    const left = document.createElement('div'), right = document.createElement('div');
    left.append(workout,actions,recent);
    right.append(goal);
    right.insertAdjacentHTML('beforeend',stepsCard());
    right.insertAdjacentHTML('beforeend', `<section class="pad pc-backup"><button class="btn btn--soft" data-action="import-data">${icon('upload',16)} Импорт копии</button>
       <button class="btn btn--soft" data-action="export-data">${icon('download',16)} Экспорт</button></section>`);
    view.replaceChildren(greeting,left,right);
  }
  if (ui.view === 'profile') {
    app.querySelector('[data-action="toggle-sound"] .list__sub').textContent = 'Сигнал об окончании отдыха';
    app.querySelector('[data-action="toggle-notify"] .list__sub').textContent = 'Пока приложение открыто';
  }
}
new MutationObserver(updateLayout).observe(app,{childList:true});
updateLayout();
