import type { RoomView } from '../../../shared/protocol';
import {
  LEVER_COLORS,
  MAX_FREQUENCY,
  MECHANISMS,
  MIN_FREQUENCY,
  formatFrequency,
  type FoghornAction,
  type FoghornView,
} from '../../../shared/foghorn';
import { h } from '../../dom';
import { harborScene } from '../../harbor';
import { emblemArt, lampArt, leverArt } from './art';
import { describeRhythm, flashSteps } from './rhythm';

/** 发出去了就返回 true。 */
type Act = (action: FoghornAction) => boolean;

const CODE_LENGTH = 4;
const LOSS_TEXT: Record<string, string> = { strikes: '按错太多次，警报响了，门锁死了。', time: '时间到了，雾把信号站吞没了。' };

/** 信号站里的画面：三个机关，一次看一个。 */
export class FoghornBoard {
  readonly element = h('div', { class: 'board' });
  private readonly tabs = h('div', { class: 'mechanisms', role: 'group', 'aria-label': '机关' });
  private readonly panel = h('div', { class: 'panel' });
  private view: FoghornView | null = null;
  private room: RoomView | null = null;
  /** 正看着哪个机关。解开的可以翻回去看。 */
  private shown = 0;
  private drawn = '';
  private selectedLever: number | null = null;
  private frequency = Math.round((MIN_FREQUENCY + MAX_FREQUENCY) / 2);
  private code = '';
  private flashTimer = 0;
  /** 动作发出去了，还没见到结果，按钮先不能再点。 */
  private isWaiting = false;

  constructor(private readonly act: Act, private readonly playAgain: () => void) {
    this.element.append(this.tabs, this.panel);
  }

  get score(): { strikes: number; maxStrikes: number } {
    return { strikes: this.view?.strikes ?? 0, maxStrikes: this.view?.maxStrikes ?? 0 };
  }

  update(room: RoomView): void {
    const view = room.view as FoghornView;
    const before = this.view;
    this.view = view;
    this.room = room;
    if (this.isWaiting) {
      // 局面没变，多半是动作在断线时丢了。重画一次，按钮才能再点。没丢也不怕，服务器同一下只算一次。
      this.isWaiting = false;
      this.drawn = '';
    }
    if (!before || before.stage !== view.stage) {
      this.shown = Math.min(view.stage, MECHANISMS.length - 1);
    }
    if (before && before.turn !== view.turn) {
      this.selectedLever = null;
      this.code = '';
    }
    if (before && view.strikes > before.strikes) {
      this.shake();
    }
    this.draw();
  }

  private draw(): void {
    // 计时每次同步都会来，画面没变就不重画，免得打断正在按的手和正在闪的灯。
    const key = JSON.stringify([this.view, this.shown, this.room?.phase]);
    if (!this.view || !this.room || key === this.drawn) {
      return;
    }
    this.drawn = key;
    clearTimeout(this.flashTimer);
    this.drawTabs(this.view);
    if (this.room.phase === 'over') {
      this.panel.replaceChildren(this.ending(this.room, this.view));
      return;
    }
    const isCurrent = this.shown === this.view.stage;
    this.panel.replaceChildren([
      () => this.levers(this.view!, isCurrent),
      () => this.lamp(this.view!, isCurrent),
      () => this.safe(this.view!),
    ][this.shown]());
  }

  private perform(button: HTMLButtonElement, action: FoghornAction): void {
    this.isWaiting = this.act(action);
    button.disabled = this.isWaiting;
  }

  private drawTabs(view: FoghornView): void {
    this.tabs.hidden = this.room?.phase === 'over';
    this.tabs.replaceChildren(...MECHANISMS.map((name, index) => {
      const isSolved = index < view.stage;
      return h('button', {
        type: 'button',
        class: `mechanism ${isSolved ? 'is-solved' : ''} ${index === view.stage ? 'is-current' : ''}`,
        disabled: index > view.stage,
        'aria-pressed': index === this.shown ? 'true' : 'false',
        onclick: () => {
          this.shown = index;
          this.draw();
        },
      }, name, h('span', { class: 'mechanism-state' }, isSolved ? '已解开' : index === view.stage ? '正在解' : '锁着'));
    }));
  }

  // ---- 拉杆台 ----

  private levers(view: FoghornView, isCurrent: boolean): HTMLElement {
    const { colors, plaque, pulled } = view.levers;
    const pull = h('button', { type: 'button', class: 'button button-primary act', disabled: true }, '先点一根拉杆');
    const levers = colors.map((color, index) => {
      const order = pulled.indexOf(index);
      const name = LEVER_COLORS[color];
      return h('button', {
        type: 'button',
        class: `lever lever-${color} ${order >= 0 ? 'is-pulled' : ''}`,
        disabled: !isCurrent || order >= 0,
        'aria-label': `${name}色拉杆${order >= 0 ? `，第 ${order + 1} 个拉下` : ''}`,
        onclick: () => select(index),
      }, leverArt(), h('span', { class: 'lever-name' }, name), h('span', { class: 'lever-order' }, order >= 0 ? `第 ${order + 1} 根` : ''));
    });
    const select = (index: number) => {
      this.selectedLever = index;
      levers.forEach((lever, i) => lever.setAttribute('aria-pressed', String(i === index)));
      pull.disabled = false;
      pull.textContent = `拉下${LEVER_COLORS[colors[index]]}色拉杆`;
    };
    pull.addEventListener('click', () => {
      if (this.selectedLever !== null) {
        this.perform(pull, { type: 'pull-lever', turn: view.turn, index: this.selectedLever });
      }
    });
    return h('div', { class: 'console' },
      h('div', { class: 'window', 'aria-hidden': 'true' }, harborScene()),
      h('div', { class: 'plaque', role: 'img', 'aria-label': `铭牌上的数字是 ${plaque}` }, h('span', {}, String(plaque))),
      h('div', { class: 'lever-row' }, ...levers),
      isCurrent && pull);
  }

  // ---- 信号灯 ----

  private lamp(view: FoghornView, isCurrent: boolean): HTMLElement {
    const lamp = view.lamp!;
    const art = lampArt();
    // 看不清或者不能看闪光的人，用读屏也能玩。
    art.setAttribute('aria-label', `屋顶的信号灯在闪：${describeRhythm(lamp.pattern)}`);
    this.flash(art, lamp.pattern);
    if (!isCurrent) {
      return h('div', { class: 'lamp' }, art, h('p', { class: 'readout' }, `旋钮停在 ${formatFrequency(lamp.tuned!)}`));
    }

    const readout = h('output', { class: 'readout', for: 'tuner' });
    const tuner = h('input', {
      id: 'tuner', type: 'range', min: MIN_FREQUENCY, max: MAX_FREQUENCY, step: 1, 'aria-label': '频率旋钮',
    });
    const set = (value: number) => {
      this.frequency = Math.min(MAX_FREQUENCY, Math.max(MIN_FREQUENCY, value));
      tuner.value = String(this.frequency);
      tuner.setAttribute('aria-valuetext', formatFrequency(this.frequency));
      readout.textContent = formatFrequency(this.frequency);
    };
    tuner.addEventListener('input', () => set(Number(tuner.value)));
    set(this.frequency);
    const step = (label: string, delta: number, name: string) =>
      holdButton(h('button', { type: 'button', class: 'button step', 'aria-label': name }, label), () => set(this.frequency + delta));

    return h('div', { class: 'lamp' },
      art,
      h('div', { class: 'tuner' },
        readout,
        h('div', { class: 'tuner-row' }, step('−', -1, '调低一点'), tuner, step('+', 1, '调高一点')),
        h('button', {
          type: 'button',
          class: 'button button-primary act',
          onclick: (event: Event) => {
            this.perform(event.currentTarget as HTMLButtonElement, { type: 'tune', turn: view.turn, frequency: this.frequency });
          },
        }, '就停在这个频率')));
  }

  private flash(art: SVGSVGElement, pattern: string): void {
    const steps = flashSteps(pattern);
    let index = steps.length - 1;
    const next = () => {
      index = (index + 1) % steps.length;
      art.classList.toggle('is-lit', steps[index].isOn);
      this.flashTimer = window.setTimeout(next, steps[index].ms);
    };
    this.flashTimer = window.setTimeout(next, 700);
  }

  // ---- 保险柜 ----

  private safe(view: FoghornView): HTMLElement {
    const slots = h('div', { class: 'code', role: 'status' });
    const open = h('button', { type: 'button', class: 'button button-primary act' }, '转动把手');
    const show = () => {
      slots.replaceChildren(...Array.from({ length: CODE_LENGTH }, (_, i) => h('span', {}, this.code[i] ?? '')));
      slots.setAttribute('aria-label', this.code ? `已输入 ${this.code}` : '还没输入密码');
      open.disabled = this.code.length < CODE_LENGTH;
    };
    const key = (label: string, press: () => void, name = label) => h('button', {
      type: 'button',
      class: 'key',
      'aria-label': name,
      onclick: () => {
        press();
        show();
      },
    }, label);
    const digit = (value: string) => key(value, () => { this.code = (this.code + value).slice(0, CODE_LENGTH); });
    open.addEventListener('click', () => {
      this.perform(open, { type: 'enter-code', turn: view.turn, code: this.code });
    });
    show();
    return h('div', { class: 'safe' },
      h('div', { class: 'safe-door' }, emblemArt(view.safe!.emblem), slots),
      h('div', { class: 'keypad' },
        ...['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(digit),
        key('清空', () => { this.code = ''; }),
        digit('0'),
        key('退格', () => { this.code = this.code.slice(0, -1); })),
      open);
  }

  // ---- 结束 ----

  private ending(room: RoomView, view: FoghornView): HTMLElement {
    const isWon = room.result?.won ?? false;
    const used = Math.round((room.clock.limitMs - room.clock.leftMs) / 1_000);
    const { levers, frequency, code } = view.answers!;
    const minutes = Math.floor(used / 60);
    return h('div', { class: `ending ${isWon ? 'is-won' : 'is-lost'}` },
      h('div', { class: 'window', 'aria-hidden': 'true' }, harborScene()),
      h('h2', { tabindex: '-1' }, isWon ? '你们出来了！' : '这次没能出来'),
      h('p', {}, isWon ? '保险柜里是大门的钥匙，雾也散了。' : LOSS_TEXT[room.result?.reason ?? ''] ?? ''),
      h('dl', { class: 'summary' },
        h('dt', {}, '用时'), h('dd', {}, `${minutes ? `${minutes} 分 ` : ''}${used % 60} 秒`),
        h('dt', {}, '按错'), h('dd', {}, `${view.strikes} 次`),
        h('dt', {}, '答案'), h('dd', {}, `先拉${LEVER_COLORS[levers[0]]}色，再拉${LEVER_COLORS[levers[1]]}色；频率 ${formatFrequency(frequency)}；密码 ${code}`)),
      h('button', { type: 'button', class: 'button button-primary', onclick: () => this.playAgain() }, '再来一局'),
      h('p', { class: 'hint' }, '新的一局会换说明书，也要用新的邀请码。'));
  }

  private shake(): void {
    navigator.vibrate?.(120);
    this.panel.classList.remove('is-wrong');
    void this.panel.offsetWidth;
    this.panel.classList.add('is-wrong');
  }
}

/** 按住会一直动的按钮。 */
function holdButton(button: HTMLButtonElement, press: () => void): HTMLButtonElement {
  let timer = 0;
  let hasRepeated = false;
  const stop = () => clearTimeout(timer);
  button.addEventListener('pointerdown', () => {
    hasRepeated = false;
    const repeat = () => {
      hasRepeated = true;
      press();
      timer = window.setTimeout(repeat, 70);
    };
    timer = window.setTimeout(repeat, 400);
  });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'contextmenu']) {
    button.addEventListener(type, stop);
  }
  button.addEventListener('click', (event) => {
    // 按住以后松手也会有一次点击，不能再多动一下。detail 是 0 的来自键盘。
    if (!hasRepeated || event.detail === 0) {
      press();
    }
  });
  return button;
}
