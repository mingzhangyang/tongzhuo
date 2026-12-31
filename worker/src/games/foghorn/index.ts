import { ROUND } from '../../../../shared/config';
import {
  FOGHORN_ID,
  MAX_FREQUENCY,
  MECHANISMS,
  MIN_FREQUENCY,
  type FoghornAction,
  type FoghornView,
} from '../../../../shared/foghorn';
import { isObjectRecord } from '../../../../shared/protocol';
import type { ActOutcome, GameModule, GameResult } from '../module';
import { createRandom } from '../random';
import { createLamp, type LampPuzzle } from './lamp';
import { LEVER_COUNT, createLevers, type LeverPuzzle } from './levers';
import { createSafe, type SafePuzzle } from './safe';

/** 在房间里动手的人。 */
export const OPERATOR = 'operator';
/** 拿着说明书的 agent。 */
export const GUIDE = 'guide';

export interface FoghornState {
  levers: LeverPuzzle;
  lamp: LampPuzzle;
  safe: SafePuzzle;
  /** 开局时就写好存下来，这样对局途中更新程序也不会换掉说明书。 */
  manual: string;
  turn: number;
  strikes: number;
  stage: number;
  pulled: number[];
  tuned: number | null;
  result: GameResult | null;
}

const INTRO = [
  '《雾港信号站值班手册》（只用于这一局）',
  '',
  '你的搭档在信号站里，看得见机关、能动手，但看不到这本手册。你看不到房间，要靠问。',
  `按顺序过三关：${MECHANISMS.join('、')}。每按错一次记一个叉，${ROUND.maxStrikes} 个叉这局就输，时间到也算输。`,
];

function parseAction(value: unknown): FoghornAction | null {
  if (!isObjectRecord(value) || !Number.isInteger(value.turn)) {
    return null;
  }
  const isBetween = (input: unknown, min: number, max: number) =>
    Number.isInteger(input) && (input as number) >= min && (input as number) <= max;
  const isValid = (value.type === 'pull-lever' && isBetween(value.index, 0, LEVER_COUNT - 1))
    || (value.type === 'tune' && isBetween(value.frequency, MIN_FREQUENCY, MAX_FREQUENCY))
    || (value.type === 'enter-code' && typeof value.code === 'string' && /^\d{4}$/.test(value.code));
  return isValid ? value as FoghornAction : null;
}

const STAGE_OF: Record<FoghornAction['type'], number> = { 'pull-lever': 0, tune: 1, 'enter-code': 2 };

function correct(state: FoghornState, action: FoghornAction): FoghornState | null {
  switch (action.type) {
    case 'pull-lever': {
      if (state.levers.answer[state.pulled.length] !== action.index) {
        return null;
      }
      const pulled = [...state.pulled, action.index];
      return { ...state, pulled, stage: pulled.length === state.levers.answer.length ? 1 : 0 };
    }
    case 'tune':
      return state.lamp.frequency === action.frequency ? { ...state, tuned: action.frequency, stage: 2 } : null;
    case 'enter-code':
      return state.safe.code === action.code
        ? { ...state, stage: 3, result: { won: true, reason: 'escaped' } }
        : null;
  }
}

function act(state: FoghornState, role: string, input: unknown): ActOutcome<FoghornState> {
  const action = parseAction(input);
  if (role !== OPERATOR || !action) {
    return { error: 'invalid-action' };
  }
  if (state.result || action.turn !== state.turn || STAGE_OF[action.type] !== state.stage
    || (action.type === 'pull-lever' && state.pulled.includes(action.index))) {
    // 多半是同一下点了两次，或者画面还没更新。不记叉。
    return { error: 'stale-action' };
  }

  const mechanism = MECHANISMS[state.stage];
  const next = correct(state, action);
  if (next) {
    const event = next.stage === state.stage
      ? '第一根拉杆拉对了。'
      : next.stage === MECHANISMS.length
        ? '保险柜开了，你们出来了！'
        : `「${mechanism}」解开了，轮到「${MECHANISMS[next.stage]}」。`;
    return { state: { ...next, turn: state.turn + 1 }, events: [event] };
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
    events: [`「${mechanism}」按错了，记一个叉（${strikes}/${ROUND.maxStrikes}）。${isLost ? '这局输了。' : ''}`],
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
    const safe = createSafe(random, levers.puzzle, lamp.puzzle);
    const sections = [levers.manual, lamp.manual, safe.manual]
      .flatMap((lines, index) => ['', `【${index + 1}】${MECHANISMS[index]}`, ...lines]);
    return {
      levers: levers.puzzle,
      lamp: lamp.puzzle,
      safe: safe.puzzle,
      manual: [...INTRO, ...sections].join('\n'),
      turn: 0,
      strikes: 0,
      stage: 0,
      pulled: [],
      tuned: null,
      result: null,
    };
  },

  viewFor(state, role): FoghornView | null {
    if (role !== OPERATOR) {
      return null;
    }
    const { levers, lamp, safe, stage, result } = state;
    return {
      turn: state.turn,
      strikes: state.strikes,
      maxStrikes: ROUND.maxStrikes,
      stage,
      levers: { colors: levers.colors, plaque: levers.plaque, pulled: state.pulled },
      lamp: stage >= 1 ? { pattern: lamp.pattern, tuned: state.tuned } : null,
      safe: stage >= 2 ? { emblem: safe.emblem, isOpen: stage >= 3 } : null,
      answers: result && {
        levers: levers.answer.map((index) => levers.colors[index]),
        frequency: lamp.frequency,
        code: safe.code,
      },
    };
  },

  handoutFor(state, role) {
    return role === GUIDE ? state.manual : null;
  },

  agentStatus(state) {
    return {
      strikes: state.strikes,
      max_strikes: ROUND.maxStrikes,
      mechanisms: MECHANISMS.map((name, index) => ({
        name,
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
