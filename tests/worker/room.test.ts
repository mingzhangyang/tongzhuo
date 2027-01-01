import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGENT, CHAT, ROOM_TTL_MS, ROUND } from '../../shared/config';
import { SEALS, type FoghornView, type Seal } from '../../shared/foghorn';
import { CLOSE_CODES } from '../../shared/protocol';
import { ScriptedGuide, describeView } from '../support/guide';
import { TestRoom, settle, type Browser } from './harness';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
});
afterEach(() => {
  vi.useRealTimers();
});

const gameView = (browser: Browser) => browser.view.view as FoghornView;

async function mistake(test: TestRoom, browser: Browser): Promise<void> {
  const { levers, pulled, turn } = test.secretGame;
  const index = [0, 1, 2, 3].find((i) => i !== levers.answer[pulled.length] && !pulled.includes(i));
  await browser.send({ type: 'act', action: { type: 'pull-lever', turn, index } });
}

/** agent 一直开着「等消息」，等够 `ms`。 */
async function keepWaiting(test: TestRoom, code: string, ms: number): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const waiting = test.agent(code, 'wait');
    await settle();
    await test.advance(Math.min(AGENT.waitMs, until - Date.now()));
    if (Date.now() >= until) {
      return;
    }
    await waiting;
  }
}

describe('座位', () => {
  it('第一个人坐下，第二个人进不来', async () => {
    const test = await TestRoom.open();
    const browser = await test.join('小明');
    expect(browser.view).toMatchObject({ phase: 'lobby', canStart: false, yourSeat: 'p1' });
    const other = await test.join('路人');
    expect(other.errors).toEqual(['room-full']);
    expect(other.socket.closed?.code).toBe(CLOSE_CODES.roomFull);
  });

  it('同一个人从新连接回来，坐回原位，旧连接关掉', async () => {
    const test = await TestRoom.open();
    const old = await test.join('小明');
    await old.send({ type: 'chat', text: '在吗' });
    const back = await test.join('小明');
    expect(old.socket.closed?.code).toBe(CLOSE_CODES.replaced);
    expect(back.view.yourSeat).toBe('p1');
    expect(back.chat.map(({ text }) => text)).toEqual(['在吗']);
  });

  it('没入座不能做任何事', async () => {
    const test = await TestRoom.open();
    const browser = test.connect();
    for (const type of ['chat', 'invite-agent', 'replace-agent', 'start', 'act']) {
      await browser.send({ type, text: 'x' });
    }
    expect(new Set(browser.errors)).toEqual(new Set(['not-joined']));
    expect(test.storage.values.size).toBe(0);
  });

  it('邀请码只给邀请的人；再要一次还是同一个；换新的以后旧的作废', async () => {
    const test = await TestRoom.open();
    const browser = await test.join();
    await browser.send({ type: 'invite-agent' });
    const first = browser.code;
    expect(first).toMatch(/^ROOM123456\.[A-Za-z0-9]{32}$/);
    await browser.send({ type: 'invite-agent' });
    expect(browser.code).toBe(first);
    await test.agent(first, 'join', { name: '小C' });
    await browser.send({ type: 'replace-agent' });
    expect(browser.code).not.toBe(first);
    expect(await test.agent(first, 'state')).toEqual({ error: 'invalid-code' });
    expect(browser.view.seats.find((seat) => seat.kind === 'agent')).toMatchObject({ isPresent: false });
  });

  it('发给页面的房间状态里没有座位的钥匙', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    const sent = browser.socket.sent.filter((data) => !data.includes('"type":"invite"')).join('\n');
    expect(sent).not.toContain(code.split('.')[1]);
    expect(sent).not.toContain('token-of');
  });

  it('乱编的邀请码不会在房间里留下任何东西', async () => {
    const test = await TestRoom.open();
    expect(await test.agent(`ROOM123456.${'x'.repeat(32)}`, 'join')).toEqual({ error: 'invalid-code' });
    expect(test.storage.values.size).toBe(0);
    expect(test.storage.alarmAt).toBeNull();
  });

  it('agent 没坐下就不能开始', async () => {
    const test = await TestRoom.open();
    const browser = await test.join();
    await browser.send({ type: 'invite-agent' });
    await browser.send({ type: 'start' });
    expect(browser.errors).toEqual(['cannot-start']);
    await test.agent(browser.code, 'join');
    expect(browser.view.canStart).toBe(true);
  });

  it('没人进出的房间到期就清空', async () => {
    const test = await TestRoom.open();
    const browser = await test.join();
    await test.disconnect(browser);
    await test.advance(ROOM_TTL_MS + SECOND);
    expect(test.storage.values.size).toBe(0);
  });
});

describe('说明书不泄露', () => {
  it('玩家从头到尾收到的东西里，没有说明书、种子和没到时候的答案', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    const { manual, lamp, safe, levers } = test.secretGame;
    await browser.send({ type: 'act', action: { type: 'read-manual' } });
    await browser.send({ type: 'manual' });
    await mistake(test, browser);
    const sent = browser.socket.sent.join('\n');
    for (const line of manual.split('\n').filter((text) => /^(-|\d\.) /.test(text))) {
      expect(sent).not.toContain(line);
    }
    expect(sent).not.toMatch(/seed|manual|answer"|"code":"\d{4}"/);
    expect(gameView(browser)).toMatchObject({ lamp: null, chart: null, safe: null, answers: null, story: null });
    expect(sent).not.toContain(`"${lamp.word}"`);
    expect(sent).not.toContain(safe.code);
    expect(sent).not.toContain(JSON.stringify(levers.answer));
    // agent 那边拿得到。
    expect((await test.agent(code, 'manual')).manual).toBe(manual);
  });

  it('开始前谁也拿不到说明书', async () => {
    const test = await TestRoom.open();
    const browser = await test.join();
    await browser.send({ type: 'invite-agent' });
    expect(await test.agent(browser.code, 'manual')).toEqual({ error: 'not-joined' });
    await test.agent(browser.code, 'join');
    expect(await test.agent(browser.code, 'manual')).toEqual({ error: 'not-started' });
  });

  it('agent 的回答里没有画面', async () => {
    const test = await TestRoom.open();
    const { code } = await test.start();
    const { levers } = test.secretGame;
    const state = JSON.stringify((await test.agent(code, 'state')).state);
    expect(state).not.toMatch(/plaque|colors|emblem|pattern|levers/);
    levers.colors.forEach((color) => expect(state).not.toContain(color));
  });
});

describe('计时', () => {
  it('agent 一直在时，满 15 分钟就输', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await keepWaiting(test, code, ROUND.limitMs - SECOND);
    expect(browser.view.phase).toBe('playing');
    await keepWaiting(test, code, 2 * SECOND);
    expect(browser.view).toMatchObject({ phase: 'over', result: { won: false, reason: 'time' }, clock: { leftMs: 0, isRunning: false } });
    expect(gameView(browser).answers).not.toBeNull();
    expect((await test.agent(code, 'wait')).state).toMatchObject({ phase: 'over', result: { reason: 'time' } });
  });

  it('开始前不计时', async () => {
    const test = await TestRoom.open();
    const browser = await test.join();
    await browser.send({ type: 'invite-agent' });
    await test.agent(browser.code, 'join');
    await test.advance(10 * SECOND);
    expect(browser.view.clock).toMatchObject({ leftMs: ROUND.limitMs, isRunning: false });
  });

  it('agent 没动静就停表，多久都不会到时；回来后从停的地方接着走', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await test.advance(AGENT.silentAfterMs);
    expect(browser.view.clock).toMatchObject({ isRunning: false, leftMs: ROUND.limitMs - AGENT.silentAfterMs });
    expect(browser.view.seats[1].agent?.presence).toBe('silent');
    await test.advance(AGENT.quietAfterMs - AGENT.silentAfterMs);
    expect(browser.view.seats[1].agent?.presence).toBe('quiet');
    await test.advance(60 * MINUTE);
    expect(browser.view.phase).toBe('playing');
    expect(browser.view.seats[1]).toMatchObject({ isPresent: false, agent: { presence: 'absent' } });

    const { state } = await test.agent(code, 'state');
    expect(state).toMatchObject({ phase: 'playing', seconds_left: (ROUND.limitMs - AGENT.silentAfterMs) / SECOND });
    expect(browser.view.clock.isRunning).toBe(true);
    expect(browser.view.seats[1].agent?.presence).toBe('active');
    await test.advance(10 * SECOND);
    expect((await test.agent(code, 'state')).state?.seconds_left).toBe((ROUND.limitMs - AGENT.silentAfterMs) / SECOND - 10);
  });

  it('停表的定时器来晚了，也只算到没动静的那一刻', async () => {
    const test = await TestRoom.open();
    const { code } = await test.start();
    await vi.advanceTimersByTimeAsync(20 * MINUTE);
    expect((await test.agent(code, 'state')).state).toMatchObject({
      phase: 'playing',
      seconds_left: (ROUND.limitMs - AGENT.silentAfterMs) / SECOND,
    });
  });

  it('等消息的时候算在场，不停表', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await test.advance(40 * SECOND);
    await test.agent(code, 'state');
    const waiting = test.agent(code, 'wait');
    await settle();
    await test.advance(20 * SECOND);
    expect(browser.view.clock.isRunning).toBe(true);
    expect(browser.view.seats[1].agent?.presence).toBe('active');
    await test.advance(5 * SECOND);
    await waiting;
    await test.advance(AGENT.silentAfterMs);
    expect(browser.view.clock).toMatchObject({ isRunning: false, leftMs: ROUND.limitMs - 65 * SECOND - AGENT.silentAfterMs });
  });

  it('换了 agent 时停表，新的坐下后接着走，读到的是同一本说明书', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    const { manual } = await test.agent(code, 'manual');
    await test.advance(10 * SECOND);
    await browser.send({ type: 'replace-agent' });
    expect(browser.view.clock).toMatchObject({ isRunning: false, leftMs: ROUND.limitMs - 10 * SECOND });
    await test.advance(30 * MINUTE);
    await test.agent(browser.code, 'join', { name: '小D' });
    expect(browser.view.clock).toMatchObject({ isRunning: true, leftMs: ROUND.limitMs - 10 * SECOND });
    expect((await test.agent(browser.code, 'manual')).manual).toBe(manual);
  });

  it('房间重启后，局面、计时和聊天都还在', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await browser.send({ type: 'chat', text: '还在吗' });
    await mistake(test, browser);
    await test.advance(10 * SECOND);
    await test.agent(code, 'state');
    await test.restart();
    const back = await test.join();
    expect(back.view).toMatchObject({ phase: 'playing', clock: { leftMs: ROUND.limitMs - 10 * SECOND } });
    expect(gameView(back).strikes).toBe(1);
    expect(back.chat.map(({ text }) => text)).toContain('还在吗');
    expect((await test.agent(code, 'state')).state).toMatchObject({ strikes: 1 });
  });
});

describe('输赢', () => {
  it('按错三次就输，结束后才公布答案', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await mistake(test, browser);
    await mistake(test, browser);
    expect(browser.view.phase).toBe('playing');
    await mistake(test, browser);
    expect(browser.view).toMatchObject({ phase: 'over', result: { won: false, reason: 'strikes' } });
    expect(gameView(browser).answers?.code).toBe(test.secretGame.safe.code);
    await mistake(test, browser);
    expect(browser.errors).toEqual(['not-playing']);
    const { state } = await test.agent(code, 'wait');
    expect(state).toMatchObject({ phase: 'over', strikes: 3, result: { won: false, reason: 'strikes' } });
  });

  it('两边只靠聊天，把一局解开', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    const guide = new ScriptedGuide((await test.agent(code, 'manual')).manual!);
    const names: Record<string, string> = { 红: 'red', 蓝: 'blue', 黄: 'yellow', 白: 'white', 绿: 'green', 黑: 'black' };
    const sealIds = Object.fromEntries(Object.entries(SEALS).map(([id, name]) => [name, id as Seal]));
    for (let stage = 0; stage < 4; stage += 1) {
      const waiting = test.agent(code, 'wait');
      await browser.send({ type: 'chat', text: describeView(gameView(browser)) });
      let { state } = await waiting;
      while (!state?.messages_for_you) {
        ({ state } = await test.agent(code, 'wait'));
      }
      await test.say(code, guide.answer((state.messages_for_you as string[]).at(-1)!));
      const instruction = browser.chat.findLast((message) => message.kind === 'agent')!.text;
      const act = (action: Record<string, unknown>) =>
        browser.send({ type: 'act', action: { turn: gameView(browser).turn, ...action } });
      if (stage === 0) {
        for (const [, color] of instruction.matchAll(/([红蓝黄白绿黑])色/g)) {
          await act({ type: 'pull-lever', index: (gameView(browser).levers.colors as string[]).indexOf(names[color]) });
        }
      } else if (stage === 1) {
        await act({ type: 'tune', frequency: Math.round(Number(instruction.match(/\d\.\d\d/)![0]) * 100) });
      } else if (stage === 2) {
        for (const name of instruction.replace('依次按：', '').split('、')) {
          await act({ type: 'press-seal', index: gameView(browser).chart!.seals.indexOf(sealIds[name]) });
        }
      } else {
        await act({ type: 'enter-code', code: instruction.match(/\d{4}/)![0] });
      }
      expect(gameView(browser).stage).toBe(stage + 1);
    }
    expect(browser.view).toMatchObject({ phase: 'over', result: { won: true } });
    expect(gameView(browser).strikes).toBe(0);
    // 日志一页一页出现在聊天里，agent 也收得到，并且知道那不是线索。
    const { pages } = test.secretGame.story!;
    expect(browser.chat.filter(({ kind }) => kind === 'note').map(({ text }) => text)).toEqual(pages);
    const { state: end } = await test.agent(code, 'wait');
    expect(end!.room_events).toContain(`值班日志（故事，不是线索）：${pages.at(-1)}`);
  });
});

describe('聊天', () => {
  it('等消息：没人说话就等满 25 秒，有人说话马上回来', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await test.agent(code, 'wait');
    let done = false;
    const idle = test.agent(code, 'wait').then((response) => { done = true; return response; });
    await settle();
    await test.advance(AGENT.waitMs - SECOND);
    expect(done).toBe(false);
    await test.advance(SECOND);
    expect((await idle).state).not.toHaveProperty('messages_for_you');

    const waiting = test.agent(code, 'wait');
    await settle();
    await browser.send({ type: 'chat', text: '灯在闪' });
    expect((await waiting).state).toMatchObject({ messages_for_you: ['灯在闪'] });
  });

  it('说完话接着等，回答直接带回来', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await test.agent(code, 'wait');
    const saying = test.agent(code, 'say', { text: '你看到了什么？' });
    await settle();
    expect(browser.chat.at(-1)).toMatchObject({ kind: 'agent', name: '小C', text: '你看到了什么？' });
    await browser.send({ type: 'chat', text: '四根拉杆' });
    expect((await saying).state).toMatchObject({ messages_for_you: ['四根拉杆'] });
  });

  it('agent 思考时到的话和房间里的事，说完话马上带回来', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await browser.send({ type: 'chat', text: '四根拉杆' });
    await test.agent(code, 'wait');
    await browser.send({ type: 'chat', text: '铭牌是 7' });
    await mistake(test, browser);
    // 时间没往前走，所以能等到就说明没有白等。
    const { state } = await test.agent(code, 'say', { text: '铭牌上是几？' });
    expect(state?.messages_for_you).toEqual(['铭牌是 7']);
    expect(state?.room_events).toEqual([expect.stringContaining('按错了')]);
  });

  it('没回答的消息会一直带着，说话后才算回答了', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await browser.send({ type: 'chat', text: '第一句' });
    expect((await test.agent(code, 'wait')).state?.messages_for_you).toEqual(['第一句']);
    expect((await test.agent(code, 'state')).state?.messages_for_you).toEqual(['第一句']);
    expect((await test.say(code, '收到')).state).not.toHaveProperty('messages_for_you');
  });

  it('agent 掉线时消息排着队，最多留 10 条，回来一次给它', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await test.advance(20 * MINUTE);
    for (let i = 1; i <= 12; i += 1) {
      await browser.send({ type: 'chat', text: `第 ${i} 条` });
      await test.advance(2 * SECOND);
    }
    const { state } = await test.agent(code, 'wait');
    expect(state?.messages_for_you).toHaveLength(AGENT.maxPendingMessages);
    expect((state?.messages_for_you as string[]).at(-1)).toBe('第 12 条');
  });

  it('每收到一条消息最多回两条，再多就退回', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await test.say(code, '先打个招呼');
    expect((await test.say(code, '再来一句')).error).toBe('wait-for-person');
    await browser.send({ type: 'chat', text: '你好' });
    expect((await test.say(code, '一')).error).toBeUndefined();
    expect((await test.say(code, '二')).error).toBeUndefined();
    expect((await test.say(code, '三')).error).toBe('wait-for-person');
    await browser.send({ type: 'chat', text: '嗯' });
    expect((await test.say(code, '四')).error).toBeUndefined();
  });

  it('人的消息有长度、频率和总数的上限', async () => {
    const test = await TestRoom.open();
    const browser = await test.join();
    await browser.send({ type: 'chat', text: 'x'.repeat(CHAT.maxLength + 1) });
    expect(browser.errors).toEqual(['message-too-long']);
    for (let i = 0; i < CHAT.maxPerTenSeconds + 1; i += 1) {
      await browser.send({ type: 'chat', text: `${i}` });
    }
    expect(browser.errors.at(-1)).toBe('rate-limited');
    for (let i = 0; i < CHAT.maxMessages; i += 1) {
      await vi.advanceTimersByTimeAsync(1_100);
      await browser.send({ type: 'chat', text: `${i}` });
    }
    expect(browser.errors.at(-1)).toBe('chat-full');
    expect(browser.chat).toHaveLength(CHAT.maxMessages);
  });

  it('agent 写得太长会截断，空的退回', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    expect((await test.say(code, '  ')).error).toBe('empty-message');
    await test.say(code, '长'.repeat(2_000));
    expect(browser.chat.at(-1)!.text).toHaveLength(CHAT.maxLength);
  });

  it('一个 agent 每分钟最多调用 60 次', async () => {
    const test = await TestRoom.open();
    const { code } = await test.start();
    const errors = [];
    for (let i = 0; i < AGENT.maxCallsPerMinute + 5; i += 1) {
      errors.push((await test.agent(code, 'state')).error);
    }
    expect(errors.filter((error) => error === 'rate-limited').length).toBeGreaterThanOrEqual(5);
    await test.advance(MINUTE);
    expect((await test.agent(code, 'state')).error).toBeUndefined();
  });

  it('房间休眠过，也记得 agent 这一分钟调用了几次', async () => {
    const test = await TestRoom.open();
    const { code } = await test.start();
    for (let i = 0; i < AGENT.maxCallsPerMinute; i += 1) {
      await test.agent(code, 'state');
    }
    await test.advance(15 * SECOND);
    await test.restart(true);
    expect((await test.agent(code, 'state')).error).toBe('rate-limited');
    expect((await test.agent(code, 'wait')).error).toBe('rate-limited');
    await test.advance(MINUTE);
    expect((await test.agent(code, 'state')).error).toBeUndefined();
  });

  it('坏掉的消息不理会，也不影响房间', async () => {
    const test = await TestRoom.open();
    const browser = await test.join();
    for (const frame of ['', '{', '[]', '"x"', '{"type":"nope"}', `{"type":"chat","text":"${'x'.repeat(9_000)}"}`]) {
      await browser.send(frame);
    }
    expect(browser.errors).toEqual(Array(6).fill('invalid-message'));
    await browser.send({ type: 'chat', text: '还好' });
    expect(browser.chat.at(-1)!.text).toBe('还好');
  });
});

describe('正等着消息时', () => {
  /** 开始等，并记下有没有回来。 */
  const startWaiting = (test: TestRoom, code: string, op: 'wait' | 'say' = 'wait') => {
    const call = { isBack: false, answer: test.agent(code, op, op === 'say' ? { text: '看到什么了？' } : {}) };
    void call.answer.then(() => { call.isBack = true; });
    return call;
  };
  const startAndCatchUp = async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await test.agent(code, 'wait');
    return { test, browser, code };
  };

  it('邀请码换了，马上告诉它码不能用了', async () => {
    const { test, browser, code } = await startAndCatchUp();
    const call = startWaiting(test, code);
    await test.advance(SECOND);
    expect(call.isBack).toBe(false);
    await browser.send({ type: 'replace-agent' });
    await settle();
    expect(await call.answer).toEqual({ error: 'invalid-code' });
  });

  it('自己在另一个调用里离座，马上回来', async () => {
    const { test, code } = await startAndCatchUp();
    const call = startWaiting(test, code);
    await settle();
    await test.agent(code, 'leave');
    await settle();
    expect(await call.answer).toEqual({ error: 'not-joined' });
  });

  it('这局输了，马上知道', async () => {
    const { test, browser, code } = await startAndCatchUp();
    for (let strikes = 1; strikes <= ROUND.maxStrikes; strikes += 1) {
      const call = startWaiting(test, code);
      await settle();
      await mistake(test, browser);
      await settle();
      expect(call.isBack).toBe(true);
      expect((await call.answer).state).toMatchObject({ phase: strikes === ROUND.maxStrikes ? 'over' : 'playing', strikes });
    }
  });

  it('同时等两次，一句话只给一次，另一个接着等满', async () => {
    const { test, browser, code } = await startAndCatchUp();
    const calls = [startWaiting(test, code), startWaiting(test, code)];
    await test.advance(5 * SECOND);
    await browser.send({ type: 'chat', text: '红的' });
    await settle();
    expect(calls.map(({ isBack }) => isBack)).toEqual([true, false]);
    expect((await calls[0].answer).state).toMatchObject({ messages_for_you: ['红的'] });
    await test.advance(20 * SECOND);
    expect(calls[1].isBack).toBe(true);
  });

  it('连着来两句，一句也不漏', async () => {
    const { test, browser, code } = await startAndCatchUp();
    const call = startWaiting(test, code, 'say');
    await test.advance(SECOND);
    await browser.send({ type: 'chat', text: '第一句' });
    await browser.send({ type: 'chat', text: '第二句' });
    const first = (await call.answer).state!.messages_for_you as string[];
    const later = (await test.agent(code, 'wait')).state!.messages_for_you as string[];
    expect([...new Set([...first, ...later])]).toEqual(['第一句', '第二句']);
  });

  it('人断开不打断它，等满了能看到人不在', async () => {
    const { test, browser, code } = await startAndCatchUp();
    const call = startWaiting(test, code);
    await test.advance(5 * SECOND);
    await test.disconnect(browser);
    expect(call.isBack).toBe(false);
    await test.advance(20 * SECOND);
    expect((await call.answer).state).toMatchObject({ partner: { present: false } });
  });

  it('一直接着等，就一直算在场，计时不停；不等了才停表', async () => {
    const { test, browser, code } = await startAndCatchUp();
    for (let i = 0; i < 4; i += 1) {
      const call = startWaiting(test, code);
      await test.advance(AGENT.waitMs);
      await call.answer;
    }
    expect(browser.view.clock.isRunning).toBe(true);
    expect((await test.agent(code, 'state')).state).toMatchObject({ seconds_left: 800 });
    await test.advance(10 * MINUTE);
    expect(browser.view.clock.isRunning).toBe(false);
    expect((await test.agent(code, 'state')).state).toMatchObject({ seconds_left: 755 });
  });

  it('房间中途休眠，也照样等到消息', async () => {
    const { test, browser, code } = await startAndCatchUp();
    const call = startWaiting(test, code);
    await test.advance(12 * SECOND);
    await test.restart(true);
    await browser.send({ type: 'chat', text: '红的' });
    await settle();
    expect((await call.answer).state).toMatchObject({ messages_for_you: ['红的'] });
    expect(test.agentCalls.at(-1)!.socket.sent).toHaveLength(1);
  });

  it('房间中途休眠，也照样到点回来，一直算在场', async () => {
    const { test, browser, code } = await startAndCatchUp();
    const sentBefore = browser.received.length;
    for (let i = 0; i < 4; i += 1) {
      const call = startWaiting(test, code);
      await test.advance(12 * SECOND);
      await test.restart(true);
      await test.advance(AGENT.waitMs - 12 * SECOND - 1);
      expect(call.isBack).toBe(false);
      await test.advance(1);
      expect(call.isBack).toBe(true);
    }
    expect(browser.view.clock.isRunning).toBe(true);
    expect((await test.agent(code, 'state')).state).toMatchObject({ seconds_left: 800 });
    // 什么都没变，页面不该收到东西。
    expect(browser.received).toHaveLength(sentBefore);
  });

  it('已经回答过的调用，休眠醒来后不会又当成在等', async () => {
    const { test, browser, code } = await startAndCatchUp();
    const call = startWaiting(test, code);
    await browser.send({ type: 'chat', text: '第一句' });
    await call.answer;
    await test.restart(true);
    await test.say(code, '好');
    await mistake(test, browser);
    expect((await test.agent(code, 'wait')).state).toMatchObject({ room_events: [expect.any(String)], strikes: 1 });
    expect(test.agentCalls.at(-2)!.socket.sent).toHaveLength(1);
  });

  it('agent 那头断了，消息留给下一次调用，之后没动静就停表', async () => {
    const { test, browser, code } = await startAndCatchUp();
    // agent 都不在了，这次调用最后怎样没人看。
    test.agent(code, 'wait').catch(() => undefined);
    await test.advance(10 * SECOND);
    await test.agentCalls.at(-1)!.hangUp();
    await mistake(test, browser);
    await test.advance(AGENT.silentAfterMs - SECOND);
    expect(browser.view.clock.isRunning).toBe(true);
    await test.advance(SECOND);
    expect(browser.view.clock.isRunning).toBe(false);
    expect((await test.agent(code, 'wait')).state).toMatchObject({ room_events: [expect.any(String)], strikes: 1 });
  });

  it('正好在部署，就马上出错，不会一直挂着；之后接着玩', async () => {
    const { test, code } = await startAndCatchUp();
    const failed = expect(test.agent(code, 'wait')).rejects.toThrow('closed');
    await test.advance(SECOND);
    await test.restart();
    await failed;
    expect((await test.agent(code, 'state')).state).toMatchObject({ phase: 'playing', partner: { present: false } });
  });

  it('房间到点了也不回答，最多再等 10 秒', async () => {
    const { test, code } = await startAndCatchUp();
    const failed = expect(test.agent(code, 'wait')).rejects.toThrow('did not answer');
    await settle();
    test.room.webSocketMessage = () => undefined;
    await vi.advanceTimersByTimeAsync(AGENT.waitMs + 10 * SECOND);
    await failed;
  });

  it('玩家收到的消息不会发给 agent 的连接', async () => {
    const { test, browser, code } = await startAndCatchUp();
    const call = startWaiting(test, code);
    await browser.send({ type: 'rename', name: '小红' });
    expect(test.agentCalls.at(-1)!.socket.sent).toEqual([]);
    await test.advance(AGENT.waitMs);
    expect(call.isBack).toBe(true);
  });
});

describe('agent 离开', () => {
  it('离开后停表，同一个码能再坐下', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await test.agent(code, 'leave');
    expect(browser.view.clock.isRunning).toBe(false);
    expect((await test.agent(code, 'state')).error).toBe('not-joined');
    await test.agent(code, 'join', { name: '小C' });
    expect(browser.view.clock.isRunning).toBe(true);
  });

  it('人断开时 agent 看得到，还能知道断开多久', async () => {
    const test = await TestRoom.open();
    const { browser, code } = await test.start();
    await test.disconnect(browser);
    await test.advance(3 * MINUTE);
    expect((await test.agent(code, 'state')).state?.partner).toEqual({ name: '小明', present: false, away_minutes: 3 });
  });
});
