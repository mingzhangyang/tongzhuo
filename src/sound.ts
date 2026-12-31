import { read, write } from './storage';

/** 声音都是现场合成的，没有音频文件。浏览器要等人碰过页面才让出声。 */
const KEY = 'tongzhuo.sound';
let isOn = read(KEY) !== 'off';
let context: AudioContext | null = null;
let output: GainNode | null = null;
let lastTickAt = 0;

function unlock(): void {
  if (!isOn) {
    return;
  }
  if (!context) {
    context = new AudioContext();
    output = context.createGain();
    output.gain.value = 0.8;
    // 几个声音叠在一起时不破音。
    output.connect(context.createDynamicsCompressor()).connect(context.destination);
  }
  if (context.state !== 'running') {
    void context.resume();
  }
}

export function enableSound(): void {
  // 手指要等抬起来才算碰过，鼠标按下就算。
  for (const type of ['pointerdown', 'pointerup', 'keydown']) {
    window.addEventListener(type, unlock, { capture: true });
  }
}

export const isSoundOn = () => isOn;

export function setSound(value: boolean): void {
  isOn = value;
  write(KEY, value ? 'on' : 'off');
  if (value) {
    unlock();
  } else {
    void context?.suspend();
  }
}

interface Tone {
  /** 从现在起多少秒后开始，响多久。 */
  at?: number;
  length: number;
  /** 起止频率。只有一个就不变调。 */
  from: number;
  to?: number;
  gain: number;
  type?: OscillatorType;
}

/** 默认敲一下就慢慢没声。`attack` 给了就是吹响：渐强，稳住，到头才收。 */
function envelope(at: number, length: number, gain: number, attack?: number): GainNode {
  const node = context!.createGain();
  node.gain.setValueAtTime(0.0001, at);
  node.gain.exponentialRampToValueAtTime(gain, at + (attack ?? 0.004));
  if (attack) {
    node.gain.setValueAtTime(gain, at + length * 0.75);
  }
  node.gain.exponentialRampToValueAtTime(0.0001, at + length);
  node.connect(output!);
  return node;
}

function tone({ at = 0, length, from, to = from, gain, type = 'sine' }: Tone, attack?: number): void {
  const start = context!.currentTime + at;
  const oscillator = context!.createOscillator();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
  oscillator.connect(envelope(start, length, gain, attack));
  oscillator.start(start);
  oscillator.stop(start + length);
}

function noise({ at = 0, length, from, gain }: Omit<Tone, 'to' | 'type'>): void {
  const start = context!.currentTime + at;
  const buffer = context!.createBuffer(1, Math.ceil(context!.sampleRate * length), context!.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  const source = context!.createBufferSource();
  source.buffer = buffer;
  const filter = context!.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = from;
  source.connect(filter).connect(envelope(start, length, gain));
  source.start(start);
}

const foghornBlast = (at: number) => {
  tone({ at, length: 1.9, from: 98, to: 92, gain: 0.3, type: 'sawtooth' }, 0.25);
  tone({ at, length: 1.9, from: 147, to: 139, gain: 0.14, type: 'triangle' }, 0.3);
};
const chime = (notes: number[], step: number, length = 0.5) =>
  notes.forEach((from, index) => tone({ at: index * step, length, from, gain: 0.3, type: 'triangle' }));

const SOUNDS = {
  tick: () => noise({ length: 0.04, from: 2_600, gain: 0.9 }),
  select: () => tone({ length: 0.12, from: 520, to: 660, gain: 0.3, type: 'triangle' }),
  clunk: () => {
    noise({ length: 0.14, from: 420, gain: 1.6 });
    tone({ length: 0.2, from: 150, to: 60, gain: 0.8 });
  },
  right: () => chime([659, 988], 0.09, 0.35),
  solved: () => chime([523, 659, 784, 1_047], 0.1),
  wrong: () => {
    tone({ length: 0.5, from: 196, to: 150, gain: 0.32, type: 'square' }, 0.01);
    tone({ length: 0.5, from: 208, to: 158, gain: 0.26, type: 'square' }, 0.01);
  },
  message: () => {
    noise({ length: 0.08, from: 1_800, gain: 0.5 });
    tone({ at: 0.05, length: 0.18, from: 880, gain: 0.22 });
  },
  page: () => {
    noise({ length: 0.18, from: 3_400, gain: 0.6 });
    noise({ at: 0.13, length: 0.24, from: 2_400, gain: 0.5 });
  },
  hurry: () => tone({ length: 0.08, from: 1_200, gain: 0.25, type: 'square' }),
  start: () => foghornBlast(0),
  win: () => {
    foghornBlast(0);
    [523, 659, 784, 1_047, 1_319].forEach((from, index) => tone({ at: 0.5 + index * 0.14, length: 1.1, from, gain: 0.18, type: 'triangle' }));
  },
  lose: () => [392, 330, 262, 196].forEach((from, index) => tone({ at: index * 0.22, length: 0.7, from, gain: 0.2, type: 'triangle' })),
};

const canPlay = () => isOn && context?.state === 'running' && !document.hidden;

export function play(name: keyof typeof SOUNDS): void {
  if (!canPlay()) {
    return;
  }
  if (name === 'tick') {
    // 拖旋钮时一秒能动几十格。
    if (performance.now() - lastTickAt < 35) {
      return;
    }
    lastTickAt = performance.now();
  }
  SOUNDS[name]();
}

/** 灯亮多久就响多久，像发报。听着比看着容易分长短。 */
export function lampTone(ms: number): void {
  if (canPlay()) {
    tone({ length: ms / 1_000, from: 587, gain: 0.12 }, 0.015);
  }
}
