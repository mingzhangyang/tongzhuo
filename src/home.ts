import { ROUND } from '../shared/config';
import { createRoomId } from '../shared/roomId';
import { h } from './dom';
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
    h('div', { class: 'home-scene' }, harborScene('YMax')),
    h('div', { class: 'home-body' },
      h('h1', {}, '同桌'),
      h('p', { class: 'home-lead' }, '带上你自己的 AI agent，坐一桌，一起从雾港信号站里出来。'),
      form,
      h('dl', { class: 'home-rules' },
        h('dt', {}, '你'), h('dd', {}, '看得见房间，能动机关，没有说明书。'),
        h('dt', {}, 'agent'), h('dd', {}, '拿着说明书，看不见房间，只能听你说。'),
        h('dt', {}, '输赢'), h('dd', {}, `解开三个机关就赢。按错 ${ROUND.maxStrikes} 次，或者满 ${ROUND.limitMs / 60_000} 分钟，就输。`),
      ),
      h('p', { class: 'home-foot' }, '要有一个能连 MCP 的 agent，比如 Claude。', h('a', { href: '/agents/' }, '怎么连')),
    ),
  ));
}
