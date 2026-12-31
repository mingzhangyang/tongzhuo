import type { RoomView } from '../../../shared/protocol';
import {
  LEVER_COLORS,
  MAX_FREQUENCY,
  MECHANISMS,
  MIN_FREQUENCY,
  SEALS,
  STORY_COUNT,
  formatFrequency,
  type FoghornAction,
  type FoghornView,
  type MechanismId,
} from '../../../shared/foghorn';
import { copyButton, h, svg } from '../../dom';
import { harborScene } from '../../harbor';
import { lampTone, play } from '../../sound';
import { beaconArt, chartPaper, emblemArt, lampArt, leverArt, mechanismIcon, sealArt } from './art';
import './board.css';
import { beaconsFor, bestScore, collectStory, countBeacons, formatUsed, logbook, rankTitle, recordWin, reportText } from './rating';
import { describeRhythm, flashSteps } from './rhythm';

/** 发出去了就返回 true。 */
type Act = (action: FoghornAction) => boolean;

const CODE_LENGTH = 4;
const LOSS_TEXT: Record<string, string> = { strikes: '按错太多次，警报响了，门锁死了。', time: '时间到了，雾把信号站吞没了。' };

/** 信号站里的画面：几个机关，一次看一个。 */
export class FoghornBoard {
  readonly element = h('div', { class: 'board' });
  private readonly tabs = h('div', { class: 'mechanisms', role: 'group', 'aria-label': '机关' });
  private readonly panel = h('div', { class: 'panel' });
  private view: FoghornView | null = null;
  private room: RoomView | null = null;
  /** 正看着哪个机关。解开的可以翻回去看。 */
  private shown = 0;
  private drawn = '';
  /** 选中了哪根拉杆或哪枚铜章，还没动手。 */
  private selected: number | null = null;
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
      this.shown = Math.min(view.stage, view.mechanisms.length - 1);
    }
    if (before && before.turn !== view.turn) {
      this.selected = null;
      this.code = '';
    }
    this.draw();
    if (before && before !== view) {
      this.react(before, view, room);
    }
  }

  /** 局面变了，让人听得到、看得到。 */
  private react(before: FoghornView, view: FoghornView, room: RoomView): void {
    const done = ({ levers, chart }: FoghornView) => levers.pulled.length + (chart?.pressed.length ?? 0);
    if (view.strikes > before.strikes) {
      this.shake();
    }
    if (room.result && !before.answers) {
      play(room.result.won ? 'win' : 'lose');
    } else if (view.strikes > before.strikes) {
      play('wrong');
    } else if (view.stage > before.stage) {
      play('solved');
      this.stamp(MECHANISMS[view.mechanisms[before.stage]]);
    } else if (done(view) > done(before)) {
      play('right');
      this.panel.querySelector('.is-latest')?.classList.add('is-moving');
    }
  }

  /** 盖一个「解开了」的章，过一会儿自己消失，不挡手。 */
  private stamp(name: string): void {
    const stamp = h('p', { class: 'stamp', 'aria-hidden': 'true' }, h('span', {}, name), '解开了');
    this.element.append(stamp);
    window.setTimeout(() => stamp.remove(), 1_700);
  }

  private draw(): void {
    // 计时每次同步都会来，画面没变就不重画，免得打断正在按的手和正在闪的灯。
    const key = JSON.stringify([this.view, this.shown, this.room?.phase]);
    if (!this.view || !this.room || key === this.drawn) {
      return;
    }
    this.drawn = key;
    // 换了机关才整块进场。同一个机关里动一下，只该动那一下。
    const scene = this.room.phase === 'over' ? 'ending' : this.view.mechanisms[this.shown];
    this.panel.classList.toggle('is-entering', this.panel.dataset.scene !== scene);
    this.panel.dataset.scene = scene;
    clearTimeout(this.flashTimer);
    this.drawTabs(this.view);
    if (this.room.phase === 'over') {
      this.panel.replaceChildren(this.ending(this.room, this.view));
      return;
    }
    const { view } = this;
    const isCurrent = this.shown === view.stage;
    const panels: Record<MechanismId, () => HTMLElement> = {
      levers: () => this.levers(view, isCurrent),
      lamp: () => this.lamp(view, isCurrent),
      chart: () => this.chart(view, isCurrent),
      safe: () => this.safe(view),
    };
    this.panel.replaceChildren(panels[view.mechanisms[this.shown]]());
  }

  private perform(button: HTMLButtonElement, action: FoghornAction): void {
    this.isWaiting = this.act(action);
    button.disabled = this.isWaiting;
  }

  private drawTabs(view: FoghornView): void {
    this.tabs.hidden = this.room?.phase === 'over';
    this.tabs.replaceChildren(...view.mechanisms.map((id, index) => {
      const isSolved = index < view.stage;
      return h('button', {
        type: 'button',
        class: `mechanism ${isSolved ? 'is-solved' : ''} ${index === view.stage ? 'is-current' : ''}`,
        disabled: index > view.stage,
        'aria-pressed': index === this.shown ? 'true' : 'false',
        onclick: () => {
          play('select');
          this.shown = index;
          this.draw();
        },
      }, mechanismIcon(id), h('span', { class: 'mechanism-name' }, MECHANISMS[id]), h('span', { class: 'mechanism-state' }, isSolved ? '已解开' : index === view.stage ? '正在解' : '锁着'));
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
        class: `lever lever-${color} ${doneClass('is-pulled', order, pulled.length)}`,
        disabled: !isCurrent || order >= 0,
        'aria-label': `${name}色拉杆${order >= 0 ? `，第 ${order + 1} 个拉下` : ''}`,
        onclick: () => select(index),
      }, leverArt(), h('span', { class: 'lever-name' }, name), h('span', { class: 'lever-order' }, order >= 0 ? `第 ${order + 1} 根` : ''));
    });
    const select = (index: number) => {
      this.selected = index;
      play('select');
      levers.forEach((lever, i) => lever.setAttribute('aria-pressed', String(i === index)));
      pull.disabled = false;
      pull.textContent = `拉下${LEVER_COLORS[colors[index]]}色拉杆`;
    };
    pull.addEventListener('click', () => {
      if (this.selected !== null) {
        play('clunk');
        this.perform(pull, { type: 'pull-lever', turn: view.turn, index: this.selected });
      }
    });
    return h('div', { class: 'console' },
      h('div', { class: 'window', 'aria-hidden': 'true' }, harborScene('window')),
      h('div', { class: 'plaque', role: 'img', 'aria-label': `铭牌上的数字是 ${plaque}` }, h('span', {}, String(plaque))),
      h('div', { class: 'lever-row plate' }, ...levers),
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
      return h('div', { class: 'lamp' }, art, h('p', { class: 'readout is-fixed' }, `旋钮停在 ${formatFrequency(lamp.tuned!)}`));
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
    const turn = (value: number) => {
      play('tick');
      set(value);
    };
    tuner.addEventListener('input', () => turn(Number(tuner.value)));
    set(this.frequency);
    const step = (label: string, delta: number, name: string) =>
      holdButton(h('button', { type: 'button', class: 'button step', 'aria-label': name }, label), () => turn(this.frequency + delta));

    return h('div', { class: 'lamp' },
      art,
      h('div', { class: 'tuner' },
        readout,
        h('div', { class: 'tuner-row' },
          step('−', -1, '调低一点'),
          h('div', { class: 'dial' }, dialScale(), tuner),
          step('+', 1, '调高一点')),
        h('button', {
          type: 'button',
          class: 'button button-primary act',
          onclick: (event: Event) => {
            play('clunk');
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
      if (steps[index].isOn) {
        lampTone(steps[index].ms);
      }
      this.flashTimer = window.setTimeout(next, steps[index].ms);
    };
    this.flashTimer = window.setTimeout(next, 700);
  }

  // ---- 海图桌 ----

  private chart(view: FoghornView, isCurrent: boolean): HTMLElement {
    const { seals, pressed } = view.chart!;
    const press = h('button', { type: 'button', class: 'button button-primary act', disabled: true }, '先点一枚铜章');
    const buttons = seals.map((seal, index) => {
      const order = pressed.indexOf(index);
      return h('button', {
        type: 'button',
        class: `seal ${doneClass('is-pressed', order, pressed.length)}`,
        disabled: !isCurrent || order >= 0,
        'aria-label': `铜章：${SEALS[seal]}${order >= 0 ? `，第 ${order + 1} 个按下` : ''}`,
        onclick: () => {
          play('select');
          this.selected = index;
          buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
          press.disabled = false;
          press.textContent = '按下这枚铜章';
        },
      }, sealArt(seal), order >= 0 && h('span', { class: 'seal-order' }, String(order + 1)));
    });
    press.addEventListener('click', () => {
      if (this.selected !== null) {
        play('clunk');
        this.perform(press, { type: 'press-seal', turn: view.turn, index: this.selected });
      }
    });
    return h('div', { class: 'chart' },
      h('div', { class: 'chart-table' }, chartPaper(), h('div', { class: 'seal-grid' }, ...buttons)),
      isCurrent && press);
  }

  // ---- 保险柜 ----

  private safe(view: FoghornView): HTMLElement {
    const slots = h('div', { class: 'code', role: 'status' });
    const open = h('button', { type: 'button', class: 'button button-primary act' }, '转动把手');
    const show = () => {
      slots.replaceChildren(...Array.from({ length: CODE_LENGTH }, (_, i) =>
        h('span', { class: i === this.code.length ? 'is-next' : '' }, this.code[i] ?? '')));
      slots.setAttribute('aria-label', this.code ? `已输入 ${this.code}` : '还没输入密码');
      open.disabled = this.code.length < CODE_LENGTH;
    };
    const key = (label: string, press: () => void, name = label) => h('button', {
      type: 'button',
      class: `key ${/\d/.test(label) ? '' : 'key-word'}`,
      'aria-label': name,
      onclick: () => {
        play('tick');
        press();
        show();
      },
    }, label);
    const digit = (value: string) => key(value, () => { this.code = (this.code + value).slice(0, CODE_LENGTH); });
    open.addEventListener('click', () => {
      play('clunk');
      this.perform(open, { type: 'enter-code', turn: view.turn, code: this.code });
    });
    show();
    return h('div', { class: 'safe' },
      h('div', { class: 'safe-door plate' }, h('div', { class: 'medallion' }, emblemArt(view.safe!.emblem)), slots),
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
    const score = { usedMs: room.clock.limitMs - room.clock.leftMs, strikes: view.strikes };
    const isRecord = isWon && recordWin(score);
    const best = bestScore();
    if (view.story) {
      collectStory(view.story);
    }
    const partner = room.seats.find((seat) => seat.kind === 'agent')?.name ?? 'agent';
    const { levers, frequency, seals, code } = view.answers!;
    const fact = (name: string, ...value: (string | HTMLElement)[]) => [h('dt', {}, name), h('dd', {}, ...value)];
    return h('div', { class: `ending ${isWon ? 'is-won' : 'is-lost'}` },
      h('div', { class: 'window', 'aria-hidden': 'true' }, harborScene('window', isWon ? 'clear' : 'lost')),
      h('p', { class: 'ending-rank' }, rankTitle(countBeacons(isWon, score))),
      h('h2', { tabindex: '-1' }, isWon ? '你们出来了！' : '这次没能出来'),
      h('p', {}, isWon ? '保险柜里是大门的钥匙，雾也散了。' : LOSS_TEXT[room.result?.reason ?? ''] ?? ''),
      h('ul', { class: 'beacons' }, ...beaconsFor(isWon, score).map(({ label, isLit }) =>
        h('li', { class: `beacon ${isLit ? 'is-lit' : ''}`, 'aria-label': `${label}：${isLit ? '点亮了' : '没点亮'}` }, beaconArt(), h('span', {}, label)))),
      view.story && h('div', { class: 'paper story-end' },
        h('p', { class: 'paper-title' }, `读完了《${view.story.title}》`),
        h('p', { class: 'story-count' }, `收进首页的日志架，${logbook().length} / ${STORY_COUNT} 本`)),
      h('dl', { class: 'summary' },
        ...fact('用时', formatUsed(score.usedMs), isRecord ? h('span', { class: 'record' }, '新纪录') : ''),
        ...(best && !isRecord ? fact('最好', `${formatUsed(best.usedMs)}，按错 ${best.strikes} 次`) : []),
        ...fact('按错', `${view.strikes} 次`),
        ...fact('答案', [
          `先拉${LEVER_COLORS[levers[0]]}色，再拉${LEVER_COLORS[levers[1]]}色`,
          `频率 ${formatFrequency(frequency)}`,
          ...(seals.length > 0 ? [seals.map((seal) => SEALS[seal]).join(' → ')] : []),
          `密码 ${code}`,
        ].join('；'))),
      h('div', { class: 'ending-actions' },
        h('button', { type: 'button', class: 'button button-primary', onclick: () => this.playAgain() }, '再来一局'),
        copyButton('复制战报', () => reportText(isWon, score, partner, view.story))),
      h('p', { class: 'hint' }, '新的一局会换说明书和日志，也要用新的邀请码。'));
  }

  private shake(): void {
    navigator.vibrate?.(120);
    this.panel.classList.remove('is-wrong');
    void this.panel.offsetWidth;
    this.panel.classList.add('is-wrong');
  }
}

/** 拉过、按过的样子。最后动的那个另外标出来，好让它动给人看。 */
function doneClass(name: string, order: number, count: number): string {
  if (order < 0) {
    return '';
  }
  return order === count - 1 ? `${name} is-latest` : name;
}

/** 收音机上的刻度。指针就是滑块自己，所以刻度两头由 CSS 让出半个滑块。 */
function dialScale(): HTMLElement {
  const span = MAX_FREQUENCY - MIN_FREQUENCY;
  const marks = Array.from({ length: span + 1 }, (_, i) => `M${i} 20v${i % 10 === 0 ? -16 : i % 5 === 0 ? -10 : -6}`).join('');
  const labels = Array.from({ length: 10 }, (_, i) => {
    const label = h('span', {}, ((MIN_FREQUENCY + i * 10) / 100).toFixed(1));
    label.style.left = `${((i * 10) / span) * 100}%`;
    return label;
  });
  return h('div', { class: 'dial-scale', 'aria-hidden': 'true' }, ...labels,
    svg(`<svg viewBox="0 0 ${span} 20" preserveAspectRatio="none"><path d="${marks}" stroke="currentColor" vector-effect="non-scaling-stroke" fill="none"/></svg>`));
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
