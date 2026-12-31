import { ROUND } from '../../../shared/config';
import { read, write } from '../../storage';
import type { Story } from '../../../shared/foghorn';
import { isObjectRecord } from '../../../shared/protocol';

export interface Score {
  usedMs: number;
  strikes: number;
}

/** 三座小灯塔，各有各的条件，得到了就点亮。 */
export function beaconsFor(isWon: boolean, { usedMs, strikes }: Score): { label: string; isLit: boolean }[] {
  return [
    { label: '走出来了', isLit: isWon },
    { label: '一次没错', isLit: isWon && strikes === 0 },
    { label: `${ROUND.swiftMs / 60_000} 分钟以内`, isLit: isWon && usedMs <= ROUND.swiftMs },
  ];
}

export const countBeacons = (isWon: boolean, score: Score) => beaconsFor(isWon, score).filter(({ isLit }) => isLit).length;

export function rankTitle(beacons: number): string {
  return ['雾中失联', '有惊无险', '老练的值守', '传说中的搭档'][beacons];
}

export function formatUsed(ms: number): string {
  const seconds = Math.round(ms / 1_000);
  return seconds < 60 ? `${seconds} 秒` : `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}

// ---- 只存在这个浏览器里的收藏 ----

const BEST_KEY = 'tongzhuo.foghorn.best';
const LOGBOOK_KEY = 'tongzhuo.foghorn.logbook';

function readJson(key: string): unknown {
  try {
    return JSON.parse(read(key) ?? 'null');
  } catch {
    return null;
  }
}

export function bestScore(): Score | null {
  const stored = readJson(BEST_KEY);
  return isObjectRecord(stored) && Number.isFinite(stored.usedMs) && Number.isFinite(stored.strikes)
    ? { usedMs: stored.usedMs as number, strikes: stored.strikes as number }
    : null;
}

/** 灯塔多的好；一样多，快的好。刷新了纪录就返回 true。同一局记多少次都一样。 */
export function recordWin(score: Score): boolean {
  const best = bestScore();
  const gain = best ? countBeacons(true, score) - countBeacons(true, best) : 1;
  const isBetter = gain > 0 || (gain === 0 && score.usedMs < best!.usedMs);
  if (isBetter) {
    write(BEST_KEY, JSON.stringify(score));
  }
  return isBetter;
}

/** 读完过的值班日志，按读完的先后。 */
export function logbook(): Story[] {
  const stored = readJson(LOGBOOK_KEY);
  return Array.isArray(stored)
    ? stored.filter((story): story is Story => isObjectRecord(story) && typeof story.id === 'string'
      && typeof story.title === 'string' && Array.isArray(story.pages) && story.pages.every((page) => typeof page === 'string'))
    : [];
}

export function collectStory(story: Story): void {
  const stories = logbook();
  if (!stories.some(({ id }) => id === story.id)) {
    write(LOGBOOK_KEY, JSON.stringify([...stories, story]));
  }
}

/** 贴给朋友看的战报。房间地址是钥匙，不能写进来。 */
export function reportText(isWon: boolean, score: Score, partner: string, story: Story | null): string {
  const beacons = countBeacons(isWon, score);
  return [
    '同桌 · 雾港信号站',
    isWon
      ? `我和我的 agent「${partner}」用 ${formatUsed(score.usedMs)}走出了雾港，按错 ${score.strikes} 次。`
      : `我和我的 agent「${partner}」迷失在了雾港里，按错 ${score.strikes} 次。`,
    `${'★'.repeat(beacons)}${'☆'.repeat(3 - beacons)} ${rankTitle(beacons)}`,
    ...(story ? [`读完的值班日志：《${story.title}》`] : []),
    `你也带上自己的 agent 来试试：${location.origin}/`,
  ].join('\n');
}
