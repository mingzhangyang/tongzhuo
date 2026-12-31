import type { RoomView } from '../shared/protocol';
import { copyButton, h } from './dom';
import { harborScene } from './harbor';
import { saveName, savedName } from './identity';
import { inviteMessage, mcpAddress } from './invite';

interface LobbyActions {
  start(): void;
  replaceAgent(): void;
  rename(name: string): void;
}

/** 开始前：把 agent 请来。 */
export class Lobby {
  readonly element: HTMLElement;
  private readonly message = h('p', { class: 'to-copy' }, '正在准备邀请码…');
  private readonly status = h('p', { class: 'lobby-status', role: 'status' });
  private readonly startButton: HTMLButtonElement;
  private invite = '';

  constructor(actions: LobbyActions) {
    this.startButton = h('button', { type: 'button', class: 'button button-primary', disabled: true, onclick: () => actions.start() }, '开始');
    const name = h('input', { id: 'name', class: 'field', type: 'text', maxlength: 20, autocomplete: 'nickname', placeholder: '玩家' });
    name.value = savedName();
    name.addEventListener('change', () => {
      saveName(name.value.trim());
      actions.rename(name.value);
    });

    this.element = h('div', { class: 'lobby' },
      h('div', { class: 'lobby-scene' }, harborScene()),
      h('div', { class: 'lobby-body' },
        h('h1', {}, '雾港信号站'),
        h('p', { class: 'lobby-lead' }, '雾太大，船进不来，门也锁上了。你在站里，说明书在你的 agent 手上。'),
        h('ol', { class: 'steps' },
          h('li', {},
            h('h2', {}, '让 agent 连上'),
            h('p', {}, '第一次玩要在你的 agent 里加一个自定义连接器，地址是：'),
            h('p', { class: 'to-copy' }, mcpAddress()),
            h('div', { class: 'step-actions' },
              copyButton('复制地址', mcpAddress),
              h('a', { class: 'text-link', href: '/agents/#connect', target: '_blank' }, '各家 agent 怎么加'))),
          h('li', {},
            h('h2', {}, '把这段话发给它'),
            this.message,
            h('div', { class: 'step-actions' },
              copyButton('复制这段话', () => inviteMessage(this.invite), 'button button-strong'),
              h('button', { type: 'button', class: 'text-link', onclick: () => actions.replaceAgent() }, '作废，换一个码')),
            h('p', { class: 'hint' }, '里面有邀请码，别贴到公开的地方。它问能不能用工具时，选一直允许，玩起来才不会断。')),
          h('li', {},
            h('h2', {}, '等它坐下，就开始'),
            this.status,
            this.startButton)),
        h('div', { class: 'lobby-name' }, h('label', { for: 'name' }, '你的昵称'), name)),
    );
  }

  setInvite(code: string): void {
    this.invite = code;
    this.message.textContent = inviteMessage(code);
  }

  update(room: RoomView): void {
    const agent = room.seats.find((seat) => seat.kind === 'agent');
    const isHere = !!agent?.isPresent;
    this.status.textContent = isHere
      ? `${agent.name} 坐下了，在等你。`
      : agent?.agent?.hasJoined ? `${agent.name} 离开了，叫它回来吧。` : 'agent 还没来。';
    this.status.classList.toggle('is-here', isHere);
    this.startButton.disabled = !room.canStart;
  }
}
