import { describe, expect, it } from 'vitest';
import { SEALS, STORY_COUNT, type FoghornAction, type FoghornView, type Seal } from '../../shared/foghorn';
import { GUIDE, OPERATOR, foghorn, type FoghornState } from '../../worker/src/games/foghorn';
import { STORIES } from '../../worker/src/games/foghorn/stories';
import { ScriptedGuide, describeView } from '../support/guide';

const viewOf = (state: FoghornState) => foghorn.viewFor(state, OPERATOR) as FoghornView;

function act(state: FoghornState, action: FoghornAction) {
  const outcome = foghorn.act(state, OPERATOR, action);
  if ('error' in outcome) {
    throw new Error(outcome.error);
  }
  return outcome;
}

/** 把 agent 说的话变成动作。 */
function follow(state: FoghornState, instruction: string): FoghornState {
  const names: Record<string, string> = { 红: 'red', 蓝: 'blue', 黄: 'yellow', 白: 'white', 绿: 'green', 黑: 'black' };
  const colors = [...instruction.matchAll(/([红蓝黄白绿黑])色/g)].map(([, color]) => names[color]);
  for (const color of colors) {
    const view = viewOf(state);
    const index = (view.levers.colors as string[]).indexOf(color);
    state = act(state, { type: 'pull-lever', turn: view.turn, index }).state;
  }
  const frequency = instruction.match(/(\d)\.(\d\d)/);
  if (frequency) {
    state = act(state, { type: 'tune', turn: state.turn, frequency: Number(frequency[1] + frequency[2]) }).state;
  }
  const sealIds = Object.fromEntries(Object.entries(SEALS).map(([id, name]) => [name, id as Seal]));
  for (const name of instruction.match(/^依次按：(.+)$/)?.[1].split('、') ?? []) {
    const view = viewOf(state);
    state = act(state, { type: 'press-seal', turn: view.turn, index: view.chart!.seals.indexOf(sealIds[name]) }).state;
  }
  const code = instruction.match(/密码是 (\d{4})/);
  return code ? act(state, { type: 'enter-code', turn: state.turn, code: code[1] }).state : state;
}

function solve(state: FoghornState): FoghornState {
  const guide = new ScriptedGuide(foghorn.handoutFor(state, GUIDE)!);
  for (let step = 0; step < 4; step += 1) {
    state = follow(state, guide.answer(describeView(viewOf(state))));
  }
  return state;
}

/** 做一件一定会错的事。 */
function mistake(state: FoghornState): FoghornAction {
  const { turn, levers, lamp, chart, safe, pulled, pressed } = state;
  const other = (answer: number[], done: number[]) =>
    [0, 1, 2, 3].find((i) => i !== answer[done.length] && !done.includes(i))!;
  switch (viewOf(state).mechanisms[state.stage]) {
    case 'levers': return { type: 'pull-lever', turn, index: other(levers.answer, pulled) };
    case 'lamp': return { type: 'tune', turn, frequency: lamp.frequency === 300 ? 301 : 300 };
    case 'chart': return { type: 'press-seal', turn, index: other(chart!.answer, pressed!) };
    default: return { type: 'enter-code', turn, code: safe.code === '0000' ? '0001' : '0000' };
  }
}

describe('雾港信号站：出题', () => {
  it('只靠说明书的文字和对画面的描述，3000 个种子全都能一次不错地解开', () => {
    for (let seed = 0; seed < 3000; seed += 1) {
      const end = solve(foghorn.create(`seed-${seed}`));
      expect(end.result, `seed-${seed}`).toEqual({ won: true, reason: 'escaped' });
      expect(end.strikes).toBe(0);
    }
  });

  it('同一个种子出同一局，不同的种子出不同的说明书', () => {
    expect(foghorn.create('same')).toEqual(foghorn.create('same'));
    const manuals = new Set(Array.from({ length: 200 }, (_, i) => foghorn.create(`m${i}`).manual));
    expect(manuals.size).toBe(200);
  });

  it('答案不会总落在同一处：每根拉杆、每条规则都有机会', () => {
    const first = new Map<number, number>();
    for (let seed = 0; seed < 800; seed += 1) {
      const [answer] = foghorn.create(`spread-${seed}`).levers.answer;
      first.set(answer, (first.get(answer) ?? 0) + 1);
    }
    for (const index of [0, 1, 2, 3]) {
      expect(first.get(index)).toBeGreaterThan(80);
    }
  });

  it('光说四下长短不够，总有另一个节奏只差停的位置', () => {
    for (let seed = 0; seed < 100; seed += 1) {
      const { manual, lamp } = foghorn.create(`lamp-${seed}`);
      const codes = [...manual.matchAll(/^- ([长短]+)，停一下，([长短]+)：/gm)].map(([, a, b]) => a + b);
      const flashes = lamp.pattern.replace(' ', '').replaceAll('L', '长').replaceAll('S', '短');
      expect(codes.filter((code) => code === flashes).length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('海图桌', () => {
  it('四个图案各不相同，也没有两个只差一处；总有别的航线只差一处', () => {
    const look = (seal: string) => seal.split('-')[0];
    for (let seed = 0; seed < 300; seed += 1) {
      const { manual, chart } = foghorn.create(`chart-${seed}`);
      expect(new Set(chart!.seals.map(look)).size).toBe(4);
      expect([...chart!.answer].sort()).toEqual([0, 1, 2, 3]);
      const looks = Object.fromEntries(Object.entries(SEALS).map(([id, name]) => [name, look(id)]));
      const routes = [...manual.matchAll(/^- .+线：(.+ → .+)$/gm)].map(([, route]) => route.split(' → '));
      expect(routes).toHaveLength(4);
      // 只说「水母」不说几条触手，就会有好几条航线都对得上。
      const alike = routes.filter((route) => chart!.seals.every((seal) => route.some((name) => looks[name] === look(seal))));
      expect(alike.length).toBeGreaterThanOrEqual(3);
      routes.forEach((route) => expect(new Set(route).size).toBe(route.length));
    }
  });

  it('按对的留着，按错只记叉；全按对了才轮到保险柜', () => {
    let state = foghorn.create('seals');
    const guide = new ScriptedGuide(state.manual);
    state = follow(state, guide.answer(describeView(viewOf(state))));
    state = follow(state, guide.answer(describeView(viewOf(state))));
    const { answer } = state.chart!;
    state = act(state, { type: 'press-seal', turn: state.turn, index: answer[0] }).state;
    expect(foghorn.act(state, OPERATOR, { type: 'press-seal', turn: state.turn, index: answer[0] })).toEqual({ error: 'stale-action' });
    state = act(state, { type: 'press-seal', turn: state.turn, index: answer[2] }).state;
    expect(viewOf(state)).toMatchObject({ strikes: 1, stage: 2, safe: null, chart: { pressed: [answer[0]] } });
    for (const index of answer.slice(1)) {
      state = act(state, { type: 'press-seal', turn: state.turn, index }).state;
    }
    expect(viewOf(state)).toMatchObject({ strikes: 1, stage: 3, chart: { pressed: answer } });
    expect(viewOf(state).safe).not.toBeNull();
  });
});

describe('值班日志', () => {
  it('每本五页，有编号，页面上写的总数对得上', () => {
    expect(STORIES).toHaveLength(STORY_COUNT);
    expect(new Set(STORIES.map(({ id }) => id)).size).toBe(STORY_COUNT);
    STORIES.forEach(({ pages }) => expect(pages).toHaveLength(5));
  });

  it('故事里没有会被当成线索的话', () => {
    for (const page of STORIES.flatMap(({ pages }) => pages)) {
      expect(page).not.toMatch(/[红蓝黄白绿黑左右]|\d|第[一二三四]|长短|触手|王冠/);
    }
  });

  it('开局一页，每解开一个机关一页，赢了才给整本', () => {
    let state = foghorn.create('story');
    const guide = new ScriptedGuide(state.manual);
    const pages = [foghorn.openingNote(state)];
    while (!state.result) {
      expect(viewOf(state).story).toBeNull();
      const instruction = guide.answer(describeView(viewOf(state)));
      const before = state;
      state = follow(state, instruction);
      pages.push(before.story!.pages[state.stage]);
    }
    expect(viewOf(state).story).toEqual(state.story);
    expect(pages).toEqual(state.story!.pages);
    const wrong = foghorn.create('story');
    expect(act(wrong, mistake(wrong)).note).toBeUndefined();
    expect(viewOf({ ...wrong, result: { won: false, reason: 'time' } }).story).toBeNull();
  });
});

it('加海图桌以前开的局，更新后还能接着玩完', () => {
  const { chart: _chart, story: _story, pressed: _pressed, ...old } = foghorn.create('old-room');
  const guide = new ScriptedGuide(old.manual);
  let state: FoghornState = old;
  expect(viewOf(state).mechanisms).toEqual(['levers', 'lamp', 'safe']);
  for (let step = 0; step < 3; step += 1) {
    state = follow(state, guide.answer(describeView(viewOf(state))));
  }
  expect(state.result).toEqual({ won: true, reason: 'escaped' });
  expect(viewOf(state)).toMatchObject({ chart: null, story: null, answers: { seals: [] } });
  expect(foghorn.openingNote(state)).toBeNull();
});

describe('雾港信号站：规则', () => {
  it('按错三次就输，前两次还能接着玩', () => {
    let state = foghorn.create('strikes');
    for (const strikes of [1, 2]) {
      state = act(state, mistake(state)).state;
      expect(state).toMatchObject({ strikes, result: null });
    }
    state = act(state, mistake(state)).state;
    expect(state.result).toEqual({ won: false, reason: 'strikes' });
    expect(foghorn.act(state, OPERATOR, mistake(state))).toEqual({ error: 'stale-action' });
  });

  it('每个机关按错都记叉，叉在整局里累计', () => {
    let state = foghorn.create('all-stages');
    const guide = new ScriptedGuide(state.manual);
    for (const strikes of [1, 2, 3]) {
      const instruction = guide.answer(describeView(viewOf(state)));
      state = act(state, mistake(state)).state;
      expect(state.strikes).toBe(strikes);
      if (strikes < 3) {
        state = follow(state, instruction);
      }
    }
    expect(state).toMatchObject({ stage: 2, result: { won: false, reason: 'strikes' } });
  });

  it('同一下点了两次只算一次', () => {
    const state = foghorn.create('double');
    const wrong = mistake(state);
    const after = act(state, wrong).state;
    expect(foghorn.act(after, OPERATOR, wrong)).toEqual({ error: 'stale-action' });
    expect(after.strikes).toBe(1);
  });

  it('不能跳关，拉下的拉杆不能再拉', () => {
    const state = foghorn.create('order');
    expect(foghorn.act(state, OPERATOR, { type: 'enter-code', turn: 0, code: state.safe.code })).toEqual({ error: 'stale-action' });
    expect(foghorn.act(state, OPERATOR, { type: 'tune', turn: 0, frequency: state.lamp.frequency })).toEqual({ error: 'stale-action' });
    expect(foghorn.act(state, OPERATOR, { type: 'press-seal', turn: 0, index: state.chart!.answer[0] })).toEqual({ error: 'stale-action' });
    const pulled = act(state, { type: 'pull-lever', turn: 0, index: state.levers.answer[0] }).state;
    expect(foghorn.act(pulled, OPERATOR, { type: 'pull-lever', turn: 1, index: state.levers.answer[0] })).toEqual({ error: 'stale-action' });
  });

  it.each([
    null, 'pull', {}, { type: 'pull-lever', index: 0 }, { type: 'pull-lever', turn: 0, index: 4 },
    { type: 'pull-lever', turn: 0, index: 1.5 }, { type: 'press-seal', turn: 0, index: 4 }, { type: 'tune', turn: 0, frequency: 3.62 },
    { type: 'enter-code', turn: 0, code: 1234 }, { type: 'enter-code', turn: 0, code: '123' }, { type: 'win', turn: 0 },
  ])('不认识的动作不理会：%j', (action) => {
    expect(foghorn.act(foghorn.create('bad'), OPERATOR, action)).toEqual({ error: 'invalid-action' });
  });

  it('agent 的座位不能动手', () => {
    const state = foghorn.create('hands-off');
    expect(foghorn.act(state, GUIDE, { type: 'pull-lever', turn: 0, index: state.levers.answer[0] })).toEqual({ error: 'invalid-action' });
  });

  it('时间到算输，已经赢了的不受影响', () => {
    expect(foghorn.timeUp(foghorn.create('late')).result).toEqual({ won: false, reason: 'time' });
    const won = solve(foghorn.create('late'));
    expect(foghorn.timeUp(won).result).toEqual({ won: true, reason: 'escaped' });
  });
});

describe('雾港信号站：谁能看到什么', () => {
  it('玩家看不到说明书、答案和还没轮到的机关', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const state = foghorn.create(`view-${seed}`);
      const view = viewOf(state);
      expect(view.lamp).toBeNull();
      expect(view.chart).toBeNull();
      expect(view.safe).toBeNull();
      expect(view.story).toBeNull();
      expect(view.answers).toBeNull();
      expect(Object.keys(view).sort()).toEqual([
        'answers', 'chart', 'lamp', 'levers', 'maxStrikes', 'mechanisms', 'safe', 'stage', 'story', 'strikes', 'turn',
      ]);
      expect(Object.keys(view.levers).sort()).toEqual(['colors', 'plaque', 'pulled']);
      expect(foghorn.handoutFor(state, OPERATOR)).toBeNull();
    }
  });

  it('agent 看不到画面：进度里没有颜色、铭牌、节奏、铜章和徽记', () => {
    const state = foghorn.create('blind');
    expect(foghorn.viewFor(state, GUIDE)).toBeNull();
    expect(JSON.stringify(foghorn.agentStatus(state))).not.toMatch(/red|blue|plaque|emblem|pattern|seal|水母|答案/);
  });

  it('按错时的提示不说错在哪、该按什么', () => {
    const state = foghorn.create('quiet');
    const { events } = act(state, mistake(state));
    expect(events).toEqual(['「拉杆台」按错了，警报灯亮了（1/3）。']);
  });
});
