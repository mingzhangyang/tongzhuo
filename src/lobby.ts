import type { RoomView } from '../shared/protocol';
import { copyButton, h, svg } from './dom';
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
  private readonly myName = h('b');
  private readonly agentName = h('b');
  private readonly table = h('div', { class: 'table', 'aria-hidden': 'true' },
    h('div', { class: 'seat seat-me' }, personArt(), this.myName, h('small', {}, '看得见房间')),
    h('div', { class: 'wire' }, h('i'), h('i'), h('i')),
    h('div', { class: 'seat seat-agent' }, robotArt(), this.agentName, h('small', {}, '拿着说明书')));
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
      h('div', { class: 'lobby-scene' }, harborScene('strip')),
      h('div', { class: 'lobby-body' },
        h('h1', {}, '雾港信号站'),
        h('p', { class: 'lobby-lead' }, '雾太大，船进不来，门也锁上了。你在站里，说明书在你的 agent 手上。'),
        this.table,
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
    this.table.classList.toggle('is-connected', isHere);
    this.myName.textContent = room.seats.find((seat) => seat.id === room.yourSeat)?.name ?? '你';
    this.agentName.textContent = isHere ? agent.name : '空着的椅子';
    this.startButton.disabled = !room.canStart;
  }
}

const figure = (marks: string) => svg(
  `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round">${marks}</svg>`,
);
const personArt = () => figure('<circle cx="32" cy="23" r="10"/><path d="M13 54c1-12 9-18 19-18s18 6 19 18M22 20c5 1 11-1 14-6 1 3 3 5 6 6"/><path d="M25 45h14v9H25Z"/>');
const robotArt = () => figure('<rect x="19" y="15" width="26" height="19" rx="6"/><path d="M32 15V8M15 22v6M49 22v6M28 28c2 2 6 2 8 0"/><circle cx="32" cy="6" r="2"/><circle cx="26.500" cy="23" r="1.800" fill="currentColor"/><circle cx="37.500" cy="23" r="1.800" fill="currentColor"/><path d="M13 54c1-10 8-14 19-14s18 4 19 14M32 44c-3-2-7-2-10-1v10c3-1 7-1 10 1 3-2 7-2 10-1V43c-3-1-7-1-10 1ZM32 44v10"/>');
