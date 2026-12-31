import { MAX_FREQUENCY, MIN_FREQUENCY, formatFrequency, type LampPattern } from '../../../../shared/foghorn';
import { integer, pick, sample, shuffle, type Random } from '../random';

const WORDS = ['鲸', '锚', '潮', '雾', '鸥', '礁', '帆', '灯', '桨', '贝', '浪', '岛'] as const;
const WORD_COUNT = 8;
const FLASH_COUNT = 4;

export interface LampPuzzle {
  pattern: LampPattern;
  word: string;
  /** 按百分之一存成整数。 */
  frequency: number;
}

/** 四下闪光，中间在某处停一下。 */
const ALL_PATTERNS: LampPattern[] = Array.from({ length: 2 ** FLASH_COUNT }, (_, bits) => {
  const flashes = Array.from({ length: FLASH_COUNT }, (__, i) => ((bits >> i) & 1 ? 'L' : 'S')).join('');
  return [1, 2, 3].map((pause) => `${flashes.slice(0, pause)} ${flashes.slice(pause)}`);
}).flat();

const flashesOf = (pattern: LampPattern) => pattern.replace(' ', '');

export function describePattern(pattern: LampPattern): string {
  return pattern.replaceAll('L', '长').replaceAll('S', '短').replace(' ', '，停一下，');
}

export function createLamp(random: Random): { puzzle: LampPuzzle; manual: string[] } {
  const pattern = pick(random, ALL_PATTERNS);
  // 至少有一个节奏长短相同、只是停的位置不同，所以光说长短不够。
  const lookalike = pick(random, ALL_PATTERNS.filter((other) => other !== pattern && flashesOf(other) === flashesOf(pattern)));
  const others = sample(random, ALL_PATTERNS.filter((other) => other !== pattern && other !== lookalike), WORD_COUNT - 2);
  const words = sample(random, WORDS, WORD_COUNT);

  const frequencies = new Set<number>();
  while (frequencies.size < WORD_COUNT) {
    frequencies.add(integer(random, MIN_FREQUENCY, MAX_FREQUENCY));
  }
  const entries = [...frequencies].map((frequency, index) => ({
    pattern: [pattern, lookalike, ...others][index],
    word: words[index],
    frequency,
  }));

  return {
    puzzle: entries[0],
    manual: [
      '屋顶的灯按长短节奏闪四下，中间停一下，然后隔得久一些，再从头闪。停在哪里也算数。',
      '先用闪码表查出这个节奏是哪个字，再用频率表查出旋钮要转到多少。',
      '',
      '闪码表：',
      ...shuffle(random, entries).map((entry) => `- ${describePattern(entry.pattern)}：${entry.word}`),
      '',
      '频率表：',
      ...shuffle(random, entries).map((entry) => `- ${entry.word}：${formatFrequency(entry.frequency)}`),
    ],
  };
}
