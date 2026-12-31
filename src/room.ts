import type { ChatMessage, ErrorCode, RoomView, SeatView } from '../shared/protocol';
import { ChatPanel } from './chat';
import { Connection, type LinkStatus } from './connection';
import { h, svg } from './dom';
import { FoghornBoard } from './games/foghorn/board';
import { goToNewRoom } from './home';
import { Lobby } from './lobby';
import { enableSound, isSoundOn, play, setSound } from './sound';

const ERROR_TEXT: Partial<Record<ErrorCode, string>> = {
  'rate-limited': '发得太快了，歇几秒再发。',
  'chat-full': '这间房的聊天条数满了。',
  'message-too-long': '这条太长了，分开发吧。',
  'cannot-start': '人还没到齐，开始不了。',
  'invite-unavailable': '现在邀请不了 agent。',
};

/** 聊天被退回时的代号。 */
const CHAT_REFUSALS = new Set<ErrorCode>(['rate-limited', 'chat-full', 'message-too-long']);

export function formatTime(ms: number): string {
  const seconds = Math.ceil(ms / 1_000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** agent 在页面上的一句话状态。 */
export function agentStatusText(seat: SeatView | undefined): string {
  switch (seat?.agent?.presence) {
    case 'active': return '在桌边';
    case 'silent': return '没动静';
    case 'quiet': return '可能停了';
    default: return seat?.agent?.hasJoined ? '离开了' : '还没来';
  }
}

export function renderRoom(app: HTMLElement, roomId: string): void {
  let room: RoomView | null = null;
  let receivedAt = 0;
  let hasAskedForInvite = false;

  const notice = h('p', { class: 'notice', role: 'status', hidden: true });
  let noticeTimer = 0;
  const showNotice = (text: string) => {
    notice.textContent = text;
    notice.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => { notice.hidden = true; }, 3_000);
  };

  const link = h('p', { class: 'link-status', role: 'status', hidden: true });
  const time = h('span', { class: 'time', role: 'timer' });
  const timeNote = h('span', { class: 'time-note' });
  const strikes = h('span', { class: 'strikes', role: 'img' });
  const agentChip = h('span', { class: 'agent-chip' });
  const stage = h('section', { class: 'stage', 'aria-label': '房间' });
  const fuse = h('i', { class: 'fuse', 'aria-hidden': 'true' });
  const header = h('header', { class: 'topbar' },
    strikes, h('div', { class: 'clock' }, time, timeNote), h('div', { class: 'topbar-end' }, agentChip, soundButton()), fuse);
  let lastSecond = -1;

  const chat = new ChatPanel((text) => {
    if (!connection.send({ type: 'chat', text })) {
      showNotice('现在没连上，连上后再发。');
      return false;
    }
    return true;
  });
  const lobby = new Lobby({
    start: () => connection.send({ type: 'start' }),
    replaceAgent: () => connection.send({ type: 'replace-agent' }),
    rename: (name) => connection.send({ type: 'rename', name }),
  });
  const board = new FoghornBoard((action) => {
    if (!connection.send({ type: 'act', action })) {
      showNotice('现在没连上，连上后再试。');
      return false;
    }
    return true;
  }, goToNewRoom);

  app.replaceChildren(h('main', { class: 'room' }, header, h('div', { class: 'room-main' }, stage, chat.element), link, notice));

  const renderClock = () => {
    if (!room) {
      return;
    }
    const { clock, phase } = room;
    const left = Math.max(0, clock.leftMs - (clock.isRunning ? Date.now() - receivedAt : 0));
    time.textContent = formatTime(left);
    app.style.setProperty('--time-left', (left / clock.limitMs).toFixed(3));
    const second = Math.ceil(left / 1_000);
    if (phase === 'playing' && clock.isRunning && second !== lastSecond && second <= 30 && second > 0) {
      play('hurry');
    }
    lastSecond = second;
    time.classList.toggle('is-low', phase === 'playing' && left < 60_000);
    const isStopped = phase === 'playing' && !clock.isRunning;
    time.classList.toggle('is-stopped', isStopped);
    timeNote.textContent = phase === 'lobby' ? '还没开始' : isStopped ? '已停表' : '';
  };

  const render = () => {
    if (!room) {
      return;
    }
    const agent = room.seats.find((seat) => seat.kind === 'agent');
    document.title = `${room.game.title} · 同桌`;
    app.dataset.phase = room.phase;
    header.hidden = room.phase === 'lobby';
    agentChip.textContent = `${agent?.agent?.hasJoined ? agent.name : 'agent'} ${agentStatusText(agent)}`;
    agentChip.dataset.presence = agent?.agent?.presence ?? 'absent';
    renderClock();
    // 对局中也要：刷新页面后，agent 停了还得把邀请再发一次。同一个座位总是同一个码。
    if (!hasAskedForInvite && room.phase !== 'over') {
      hasAskedForInvite = connection.send({ type: 'invite-agent' });
    }

    if (room.phase === 'lobby') {
      lobby.update(room);
      if (lobby.element.parentElement !== stage) {
        stage.replaceChildren(lobby.element);
      }
    } else {
      board.update(room);
      const { strikes: count, maxStrikes } = board.score;
      strikes.replaceChildren(...Array.from({ length: maxStrikes }, (_, i) => h('i', { class: i < count ? 'is-on' : '' })));
      strikes.setAttribute('aria-label', `按错 ${count} 次，满 ${maxStrikes} 次就输`);
      if (board.element.parentElement !== stage) {
        stage.replaceChildren(board.element);
      }
      // agent 停了，就把怎么叫它回来写在聊天框上面。
      chat.setHelp(room.phase === 'playing' && agent?.agent?.presence !== 'active'
        ? { name: agent?.agent?.hasJoined ? agent.name : null, onReplace: () => connection.send({ type: 'replace-agent' }) }
        : null);
    }
    chat.setSeats(room.yourSeat, agent);
  };

  const showLink = (status: LinkStatus) => {
    const texts: Record<LinkStatus, string> = {
      connecting: '', online: '', offline: '连接断了，正在重连…', replaced: '这间房在别的页面打开了。', full: '这间房已经有人坐了。',
    };
    link.replaceChildren(texts[status]);
    link.hidden = !texts[status];
    if (status === 'replaced') {
      link.append(h('button', { type: 'button', class: 'button', onclick: () => connection.open() }, '在这里继续'));
    } else if (status === 'full') {
      link.append(h('a', { class: 'button', href: '/' }, '自己开一间'));
    }
    link.classList.toggle('is-blocking', status === 'replaced' || status === 'full');
    if (status === 'offline') {
      hasAskedForInvite = false;
    }
  };

  const connection = new Connection(roomId, (message) => {
    switch (message.type) {
      case 'room':
        if (room?.phase === 'lobby' && message.room.phase === 'playing') {
          play('start');
        }
        room = message.room;
        receivedAt = Date.now();
        return render();
      case 'history':
        return chat.reset(message.messages);
      case 'chat':
        return onChat(message.message);
      case 'invite':
        lobby.setInvite(message.code);
        return chat.setInvite(message.code);
      case 'error': {
        if (CHAT_REFUSALS.has(message.code)) {
          chat.noteRefused();
        }
        const text = ERROR_TEXT[message.code];
        return text ? showNotice(text) : undefined;
      }
    }
  }, showLink);

  const onChat = (message: ChatMessage) => chat.add(message);
  window.setInterval(renderClock, 250);
  enableSound();
  followKeyboard(app);
}

function soundButton(): HTMLButtonElement {
  const icon = (isOn: boolean) => svg(`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500Z"/>${
    isOn ? '<path d="M15.500 9c1.500 1.800 1.500 4.200 0 6M18.500 6.500c3 3.200 3 7.800 0 11"/>' : '<path d="m16 9.500 5 5M21 9.500l-5 5"/>'}</svg>`);
  const button = h('button', { type: 'button', class: 'sound', 'aria-label': '声音' });
  const show = () => {
    button.replaceChildren(icon(isSoundOn()));
    button.setAttribute('aria-pressed', String(isSoundOn()));
  };
  button.addEventListener('click', () => {
    setSound(!isSoundOn());
    show();
  });
  show();
  return button;
}

/** 键盘至少这么高。地址栏收放引起的变化比它小。 */
const MIN_KEYBOARD_HEIGHT = 120;

/** 手机键盘弹出时，页面缩到剩下的高度，画面和输入框都看得见。 */
function followKeyboard(app: HTMLElement): void {
  const viewport = window.visualViewport;
  // 电脑上窗口变矮不是因为键盘。
  const isTouch = window.matchMedia('(pointer: coarse)');
  let width = 0;
  let fullHeight = 0;
  const update = () => {
    const height = viewport?.height ?? window.innerHeight;
    app.style.setProperty('--app-height', `${height}px`);
    // 矮不一定是有键盘，手机横过来也矮。要和同一个方向上没键盘时比。
    if (window.innerWidth !== width) {
      // 刚转过来，可能键盘还开着。没键盘时的高度大约就是转之前的宽度。
      fullHeight = width;
      width = window.innerWidth;
    }
    fullHeight = Math.max(fullHeight, height);
    const hasKeyboard = document.activeElement instanceof HTMLTextAreaElement && height < fullHeight - MIN_KEYBOARD_HEIGHT;
    app.classList.toggle('is-compact', isTouch.matches && hasKeyboard && height < 520);
    window.scrollTo(0, 0);
  };
  viewport?.addEventListener('resize', update);
  update();
}
