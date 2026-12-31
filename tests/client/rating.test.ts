import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUND } from '../../shared/config';
import { beaconsFor, bestScore, collectStory, countBeacons, formatUsed, logbook, recordWin, reportText } from '../../src/games/foghorn/rating';

const story = (id: string) => ({ id, title: `故事 ${id}`, pages: ['一', '二'] });
const stored = new Map<string, string>();

beforeEach(() => {
  stored.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  vi.stubGlobal('location', { origin: 'https://example.com', href: 'https://example.com/r/ABCDEF1234' });
});
afterEach(() => vi.unstubAllGlobals());

describe('三座灯塔', () => {
  it('走出来、没按错、够快，各点亮一座', () => {
    const lit = (isWon: boolean, usedMs: number, strikes: number) => beaconsFor(isWon, { usedMs, strikes }).map(({ isLit }) => isLit);
    expect(lit(true, ROUND.swiftMs, 0)).toEqual([true, true, true]);
    expect(lit(true, ROUND.swiftMs + 1, 0)).toEqual([true, true, false]);
    expect(lit(true, ROUND.swiftMs, 1)).toEqual([true, false, true]);
    expect(lit(true, ROUND.limitMs, 2)).toEqual([true, false, false]);
  });

  it('没走出来就一座也不亮，哪怕又快又没按错', () => {
    expect(countBeacons(false, { usedMs: 1_000, strikes: 0 })).toBe(0);
  });
});

describe('最好成绩', () => {
  it('先比灯塔，一样多再比快慢', () => {
    expect(recordWin({ usedMs: 200_000, strikes: 1 })).toBe(true);
    // 慢一点，但是没按错，灯塔一样多。
    expect(recordWin({ usedMs: ROUND.swiftMs + 1, strikes: 0 })).toBe(false);
    expect(recordWin({ usedMs: 100_000, strikes: 2 })).toBe(true);
    expect(recordWin({ usedMs: 300_000, strikes: 0 })).toBe(true);
    expect(recordWin({ usedMs: 50_000, strikes: 1 })).toBe(false);
    expect(bestScore()).toEqual({ usedMs: 300_000, strikes: 0 });
  });

  it('同一局的结尾打开多少次，都只算一次新纪录', () => {
    expect(recordWin({ usedMs: 90_000, strikes: 0 })).toBe(true);
    expect(recordWin({ usedMs: 90_000, strikes: 0 })).toBe(false);
  });
});

describe('日志架', () => {
  it('同一本只收一次，按读完的先后排', () => {
    ['a', 'b', 'a'].forEach((id) => collectStory(story(id)));
    expect(logbook().map(({ id }) => id)).toEqual(['a', 'b']);
  });
});

it.each(['不是 JSON', 'null', '[1, {"id": "a"}]', '{"usedMs": "快"}'])('浏览器里存的东西坏了（%s），就当没有', (value) => {
  stored.set('tongzhuo.foghorn.best', value);
  stored.set('tongzhuo.foghorn.logbook', value);
  expect(bestScore()).toBeNull();
  expect(logbook()).toEqual([]);
});

it('不让存的时候，也能在这个页面里记着', () => {
  const refuse = () => { throw new Error('SecurityError'); };
  vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
  collectStory(story('a'));
  expect(logbook()).toHaveLength(1);
});

it('战报说清输赢和成绩，只带首页网址，不带房间地址', () => {
  const won = reportText(true, { usedMs: 200_000, strikes: 1 }, '小C', story('a'));
  expect(won).toContain('用 3 分 20 秒走出了雾港，按错 1 次');
  expect(won).toContain('★★☆');
  expect(won).toContain('《故事 a》');
  expect(won).toContain('https://example.com/');
  expect(won).not.toContain('/r/');

  const lost = reportText(false, { usedMs: 200_000, strikes: 3 }, '小C', null);
  expect(lost).toContain('☆☆☆');
  expect(lost).not.toContain('值班日志');
});

it('用时按人的说法写', () => {
  expect([999, 59_400, 60_000, 754_000].map(formatUsed)).toEqual(['1 秒', '59 秒', '1 分 0 秒', '12 分 34 秒']);
});
