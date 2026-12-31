import { ROUND } from '../shared/config';
import { LEVER_COLORS, STORY_COUNT, type LeverColor } from '../shared/foghorn';
import { createRoomId } from '../shared/roomId';
import { h } from './dom';
import { leverArt, sealArt } from './games/foghorn/art';
import { bestScore, countBeacons, formatUsed, logbook } from './games/foghorn/rating';
import { harborScene } from './harbor';
import { saveName, savedName } from './identity';

export function goToNewRoom(): void {
  location.assign(`/r/${createRoomId()}`);
}

export function renderHome(app: HTMLElement): void {
  const name = h('input', {
    id: 'name', class: 'field', type: 'text', maxlength: 20, autocomplete: 'nickname', placeholder: '玩家', enterkeyhint: 'go',
  });
  name.value = savedName();

  const form = h(
    'form',
    {
      class: 'home-form',
      onsubmit: (event: Event) => {
        event.preventDefault();
        saveName(name.value.trim());
        goToNewRoom();
      },
    },
    h('label', { for: 'name' }, '你的昵称'),
    name,
    h('button', { type: 'submit', class: 'button button-primary' }, '开一间房'),
  );

  app.replaceChildren(h(
    'main',
    { class: 'home' },
    h('div', { class: 'home-scene' }, harborScene('page')),
    h('div', { class: 'home-body' },
      h('h1', {}, '同桌'),
      h('p', { class: 'home-lead' }, '带上你自己的 AI agent，坐一桌，一起从雾港信号站里出来。'),
      form,
      twoSides(),
      h('p', { class: 'home-rules' }, `四个机关都解开就赢。按错 ${ROUND.maxStrikes} 次，或者满 ${ROUND.limitMs / 60_000} 分钟，就输。`),
      shelf(),
      h('p', { class: 'home-foot' }, '要有一个能连 MCP 的 agent，比如 Claude。', h('a', { href: '/agents/' }, '怎么连')),
    ),
  ));
}

/** 一眼看懂玩法：左边是你看到的，右边是 agent 拿着的。 */
function twoSides(): HTMLElement {
  const lever = (color: LeverColor) => h('span', { class: `lever-${color}`, title: LEVER_COLORS[color] }, leverArt());
  return h('div', { class: 'sides' },
    h('section', { class: 'side' },
      h('h2', {}, '你看得见'),
      h('div', { class: 'side-art', 'aria-hidden': 'true' }, lever('red'), lever('blue'), lever('yellow'), h('span', { class: 'side-seal' }, sealArt('eye-rays'))),
      h('p', {}, '能动机关，没有说明书。')),
    h('section', { class: 'side is-manual paper' },
      h('h2', {}, 'agent 拿着'),
      h('p', { class: 'side-manual', 'aria-hidden': 'true' }, '“如果最左边那根是红色，拉左数第二根……”'),
      h('p', {}, '有说明书，看不见房间，只能听你说。')));
}

/** 最好成绩和读完的日志。都只存在这个浏览器里。 */
function shelf(): HTMLElement {
  const stories = logbook();
  const best = bestScore();
  const missing = Math.max(0, STORY_COUNT - stories.length);
  return h('section', { class: 'shelf' },
    h('h2', {}, '日志架', h('small', {}, `${stories.length} / ${STORY_COUNT}`)),
    best
      ? h('p', { class: 'best' }, `最好成绩 ${formatUsed(best.usedMs)}，按错 ${best.strikes} 次`,
        h('span', { class: 'best-stars', role: 'img', 'aria-label': `点亮了 ${countBeacons(true, best)} 座灯塔，一共 3 座` },
          '★'.repeat(countBeacons(true, best)), h('i', {}, '★'.repeat(3 - countBeacons(true, best)))))
      : h('p', { class: 'best' }, '每走出去一次，就能带走一本值班日志。'),
    ...stories.map(({ title, pages }) => h('details', { class: 'book paper' },
      h('summary', {}, title),
      ...pages.map((page) => h('p', {}, page)))),
    missing > 0 && h('p', { class: 'book is-missing' }, `还有 ${missing} 本在雾里`));
}
