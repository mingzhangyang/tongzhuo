import { ROUND } from '../../../../shared/config';
import {
  FOGHORN_ID,
  MAX_FREQUENCY,
  MECHANISMS,
  MIN_FREQUENCY,
  type FoghornAction,
  type FoghornView,
  type MechanismId,
  type Story,
} from '../../../../shared/foghorn';
import { isObjectRecord } from '../../../../shared/protocol';
import type { ActOutcome, GameModule, GameResult } from '../module';
import { createRandom, pick } from '../random';
import { SEAL_COUNT, createChart, type ChartPuzzle } from './chart';
import { createLamp, type LampPuzzle } from './lamp';
import { LEVER_COUNT, createLevers, type LeverPuzzle } from './levers';
import { createSafe, type SafePuzzle } from './safe';
import { STORIES } from './stories';

/** 在房间里动手的人。 */
export const OPERATOR = 'operator';
/** 拿着说明书的 agent。 */
export const GUIDE = 'guide';

export interface FoghornState {
  levers: LeverPuzzle;
  lamp: LampPuzzle;
  safe: SafePuzzle;
  /** 加海图桌以前开的局没有这两样，那些房间还会留几天。 */
  chart?: ChartPuzzle;
  story?: Story;
  /** 开局时就写好存下来，这样对局途中更新程序也不会换掉说明书。 */
  manual: string;
  turn: number;
  strikes: number;
  stage: number;
  pulled: number[];
  tuned: number | null;
  pressed?: number[];
  result: GameResult | null;
}

const ORDER: readonly MechanismId[] = ['levers', 'lamp', 'chart', 'safe'];

function mechanismsOf(state: FoghornState): readonly MechanismId[] {
  return state.chart ? ORDER : ORDER.filter((id) => id !== 'chart');
}

const INTRO = [
  '《雾港信号站值班手册》（只用于这一局）',
  '',
  '你的搭档在信号站里，看得见机关、能动手，但看不到这本手册。你看不到房间，要靠问。',
  `按顺序过${'零一二三四五'[ORDER.length]}关：${ORDER.map((id) => MECHANISMS[id]).join('、')}。每按错一次亮一盏警报灯，${ROUND.maxStrikes} 盏全亮这局就输，时间到也算输。`,
];

function parseAction(value: unknown): FoghornAction | null {
  if (!isObjectRecord(value) || !Number.isInteger(value.turn)) {
    return null;
  }
  const isBetween = (input: unknown, min: number, max: number) =>
    Number.isInteger(input) && (input as number) >= min && (input as number) <= max;
  const isValid = (value.type === 'pull-lever' && isBetween(value.index, 0, LEVER_COUNT - 1))
    || (value.type === 'press-seal' && isBetween(value.index, 0, SEAL_COUNT - 1))
    || (value.type === 'tune' && isBetween(value.frequency, MIN_FREQUENCY, MAX_FREQUENCY))
    || (value.type === 'enter-code' && typeof value.code === 'string' && /^\d{4}$/.test(value.code));
  return isValid ? value as FoghornAction : null;
}

const MECHANISM_OF: Record<FoghornAction['type'], MechanismId> = {
  'pull-lever': 'levers', tune: 'lamp', 'press-seal': 'chart', 'enter-code': 'safe',
};

/** 已经拉下的拉杆、按下的铜章，不能再动一次。 */
function isDone(state: FoghornState, action: FoghornAction): boolean {
  return (action.type === 'pull-lever' && state.pulled.includes(action.index))
    || (action.type === 'press-seal' && !!state.pressed?.includes(action.index));
}

/** 做对了就返回新的局面，做错了返回 null。 */
function correct(state: FoghornState, action: FoghornAction): FoghornState | null {
  const stage = state.stage + 1;
  switch (action.type) {
    case 'pull-lever': {
      if (state.levers.answer[state.pulled.length] !== action.index) {
        return null;
      }
      const pulled = [...state.pulled, action.index];
      return pulled.length === state.levers.answer.length ? { ...state, pulled, stage } : { ...state, pulled };
    }
    case 'tune':
      return state.lamp.frequency === action.frequency ? { ...state, tuned: action.frequency, stage } : null;
    case 'press-seal': {
      const { answer } = state.chart!;
      const pressed = [...state.pressed ?? [], action.index];
      if (answer[pressed.length - 1] !== action.index) {
        return null;
      }
      return pressed.length === answer.length ? { ...state, pressed, stage } : { ...state, pressed };
    }
    case 'enter-code':
      return state.safe.code === action.code
        ? { ...state, stage, result: { won: true, reason: 'escaped' } }
        : null;
  }
}

function act(state: FoghornState, role: string, input: unknown): ActOutcome<FoghornState> {
  const action = parseAction(input);
  if (role !== OPERATOR || !action) {
    return { error: 'invalid-action' };
  }
  const mechanisms = mechanismsOf(state);
  const id = mechanisms[state.stage];
  if (state.result || action.turn !== state.turn || MECHANISM_OF[action.type] !== id || isDone(state, action)) {
    // 多半是同一下点了两次，或者画面还没更新。不算按错。
    return { error: 'stale-action' };
  }

  const mechanism = MECHANISMS[id];
  const next = correct(state, action);
  if (next) {
    const isSolved = next.stage > state.stage;
    const event = !isSolved
      ? id === 'levers' ? '第一根拉杆拉对了。' : `第 ${next.pressed!.length} 枚铜章按对了。`
      : next.result
        ? '保险柜开了，你们出来了！'
        : `「${mechanism}」解开了，轮到「${MECHANISMS[mechanisms[next.stage]]}」。`;
    return { state: { ...next, turn: state.turn + 1 }, events: [event], note: isSolved ? state.story?.pages[next.stage] : undefined };
  }

  const strikes = state.strikes + 1;
  const isLost = strikes >= ROUND.maxStrikes;
  return {
    state: {
      ...state,
      strikes,
      turn: state.turn + 1,
      result: isLost ? { won: false, reason: 'strikes' } : null,
    },
    events: [`「${mechanism}」按错了，警报灯亮了（${strikes}/${ROUND.maxStrikes}）。${isLost ? '这局输了。' : ''}`],
  };
}

export const foghorn: GameModule<FoghornState> = {
  id: FOGHORN_ID,
  title: '雾港信号站',
  roles: [
    { id: OPERATOR, kind: 'person', seats: 1 },
    { id: GUIDE, kind: 'agent', seats: 1 },
  ],
  chat: { agentRepliesPerMessage: 2, maxAgentRun: 3 },
  clock: { limitMs: ROUND.limitMs, pauseWhileAgentIsSilent: ROUND.pauseWhileAgentIsSilent },

  create(seed) {
    const random = createRandom(seed);
    const levers = createLevers(random);
    const lamp = createLamp(random);
    const chart = createChart(random);
    const safe = createSafe(random, levers.puzzle, lamp.puzzle);
    const manuals = { levers, lamp, chart, safe };
    const sections = ORDER.flatMap((id, index) => ['', `【${index + 1}】${MECHANISMS[id]}`, ...manuals[id].manual]);
    return {
      levers: levers.puzzle,
      lamp: lamp.puzzle,
      chart: chart.puzzle,
      safe: safe.puzzle,
      story: pick(random, STORIES),
      manual: [...INTRO, ...sections].join('\n'),
      turn: 0,
      strikes: 0,
      stage: 0,
      pulled: [],
      tuned: null,
      pressed: [],
      result: null,
    };
  },

  openingNote(state) {
    return state.story?.pages[0] ?? null;
  },

  viewFor(state, role): FoghornView | null {
    if (role !== OPERATOR) {
      return null;
    }
    const { levers, lamp, chart, safe, stage, result } = state;
    const mechanisms = [...mechanismsOf(state)];
    const isReached = (id: MechanismId) => mechanisms.includes(id) && stage >= mechanisms.indexOf(id);
    return {
      turn: state.turn,
      strikes: state.strikes,
      maxStrikes: ROUND.maxStrikes,
      mechanisms,
      stage,
      levers: { colors: levers.colors, plaque: levers.plaque, pulled: state.pulled },
      lamp: isReached('lamp') ? { pattern: lamp.pattern, tuned: state.tuned } : null,
      chart: chart && isReached('chart') ? { seals: chart.seals, pressed: state.pressed ?? [] } : null,
      safe: isReached('safe') ? { emblem: safe.emblem, isOpen: stage >= mechanisms.length } : null,
      answers: result && {
        levers: levers.answer.map((index) => levers.colors[index]),
        frequency: lamp.frequency,
        seals: chart ? chart.answer.map((index) => chart.seals[index]) : [],
        code: safe.code,
      },
      story: result?.won ? state.story ?? null : null,
    };
  },

  handoutFor(state, role) {
    return role === GUIDE ? state.manual : null;
  },

  agentStatus(state) {
    return {
      strikes: state.strikes,
      max_strikes: ROUND.maxStrikes,
      mechanisms: mechanismsOf(state).map((id, index) => ({
        name: MECHANISMS[id],
        state: index < state.stage ? 'solved' : index === state.stage ? 'current' : 'locked',
      })),
    };
  },

  act,

  timeUp(state) {
    return state.result ? state : { ...state, result: { won: false, reason: 'time' } };
  },

  result(state) {
    return state.result;
  },
};
