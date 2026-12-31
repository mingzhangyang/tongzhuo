import type { ChatMessage, SeatView } from '../shared/protocol';
import { CHAT } from '../shared/config';
import { copyButton, h } from './dom';
import { inviteMessage } from './invite';

interface AgentHelp {
  /** 停下来的 agent。null 是座位空着，在等新的。 */
  name: string | null;
  onReplace(): void;
}

/** 和 agent 说话的地方。 */
export class ChatPanel {
  readonly element: HTMLElement;
  private readonly list = h('ol', { class: 'messages', 'aria-live': 'polite', 'aria-label': '聊天' });
  private readonly help = h('div', { class: 'agent-help', hidden: true });
  private readonly thinking = h('li', { class: 'thinking', hidden: true });
  private readonly input: HTMLTextAreaElement;
  private readonly seen = new Set<number>();
  /** 发出去了，还没在聊天里见到的话。`after` 是发的时候最新的一条。 */
  private unconfirmed: { text: string; after: number }[] = [];
  private lastId = 0;
  private mySeat = '';
  private lastKind: ChatMessage['kind'] | null = null;
  private agent: SeatView | undefined;
  private invite = '';
  private helpFor = '';

  constructor(private readonly send: (text: string) => boolean) {
    this.input = h('textarea', {
      class: 'field', rows: 1, maxlength: CHAT.maxLength, placeholder: '告诉 agent 你看到了什么', 'aria-label': '给 agent 的话', enterkeyhint: 'send',
    });
    this.input.addEventListener('keydown', (event) => {
      // 拼音输入法用回车选字时不能发出去。
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        this.submit();
      }
    });
    this.input.addEventListener('input', () => this.fitInput());
    const button = h('button', { type: 'submit', class: 'button button-strong' }, '发送');
    // 按发送时不收起键盘，好接着打下一句。
    button.addEventListener('pointerdown', (event) => event.preventDefault());
    const form = h('form', {
      class: 'composer',
      onsubmit: (event: Event) => {
        event.preventDefault();
        this.submit();
      },
    }, this.input, button);
    this.list.append(this.thinking);
    // 键盘弹出或提示出现时，列表变矮，最新的话还要看得见。
    new ResizeObserver(() => this.scrollToEnd()).observe(this.list);
    this.element = h('section', { class: 'chat', 'aria-label': '和 agent 说话' }, this.help, this.list, form);
  }

  reset(messages: ChatMessage[]): void {
    this.seen.clear();
    this.list.replaceChildren(this.thinking);
    messages.forEach((message) => this.add(message));
    // 刚连回来，这里是全部聊天。里面还没有的话，就是断线时丢了，再发一次。
    this.unconfirmed.forEach(({ text }) => this.send(text));
  }

  /** 房间没收下最早的那句，已经告诉玩家了，不用再发。 */
  noteRefused(): void {
    this.unconfirmed.shift();
  }

  add(message: ChatMessage): void {
    if (this.seen.has(message.id)) {
      return;
    }
    this.seen.add(message.id);
    this.lastId = Math.max(this.lastId, message.id);
    const confirmed = message.seatId === this.mySeat
      ? this.unconfirmed.findIndex(({ text, after }) => text === message.text && message.id > after)
      : -1;
    if (confirmed >= 0) {
      this.unconfirmed.splice(confirmed, 1);
    }
    this.lastKind = message.kind;
    const item = message.kind === 'system'
      ? h('li', { class: 'message is-system' }, message.text)
      : h('li', { class: `message is-${message.kind}` },
        h('span', { class: 'message-from' }, message.name, message.kind === 'agent' && h('span', { class: 'agent-tag' }, 'agent')),
        h('span', { class: 'message-text' }, message.text));
    this.thinking.before(item);
    this.updateThinking();
    this.scrollToEnd();
  }

  private scrollToEnd(): void {
    this.list.scrollTop = this.list.scrollHeight;
  }

  setSeats(mySeat: string, agent: SeatView | undefined): void {
    this.mySeat = mySeat;
    this.agent = agent;
    this.updateThinking();
  }

  setInvite(code: string): void {
    this.invite = code;
  }

  setHelp(help: AgentHelp | null): void {
    const key = help ? `${help.name}` : '';
    if (key === this.helpFor) {
      return;
    }
    this.helpFor = key;
    this.help.hidden = !help;
    if (help) {
      this.help.replaceChildren(
        h('p', {}, help.name
          ? `${help.name} 停下来了，表也停着，不扣你的时间。回到它那边说一句“继续”就行。`
          : '座位空着，在等 agent 坐下，表也停着。把邀请复制给它吧。'),
        h('div', { class: 'step-actions' },
          copyButton('复制邀请', () => inviteMessage(this.invite)),
          help.name && h('button', { type: 'button', class: 'text-link', onclick: () => help.onReplace() }, '换一个 agent')),
      );
    }
  }

  private updateThinking(): void {
    const isThinking = this.lastKind === 'person' && this.agent?.agent?.presence === 'active';
    this.thinking.hidden = !isThinking;
    this.thinking.textContent = `${this.agent?.name ?? 'agent'} 在翻说明书…`;
  }

  private submit(): void {
    const text = this.input.value.trim();
    if (text && this.send(text)) {
      this.unconfirmed.push({ text, after: this.lastId });
      this.input.value = '';
      this.fitInput();
    }
  }

  private fitInput(): void {
    this.input.style.height = 'auto';
    this.input.style.height = `${Math.min(this.input.scrollHeight, 96)}px`;
  }
}
