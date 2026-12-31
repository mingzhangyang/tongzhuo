import { EMBLEMS, LEVER_COLORS, type Emblem, type LeverColor } from '../../../../shared/foghorn';
import { pick, sample, shuffle, type Random } from '../random';
import type { LampPuzzle } from './lamp';
import type { LeverPuzzle } from './levers';

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

const PARTS = {
  first: '第一根拉杆的编号',
  second: '第二根拉杆的编号',
  tenths: '频率小数点后第一位',
  hundredths: '频率小数点后第二位',
} as const;
type Part = keyof typeof PARTS;

export interface SafePuzzle {
  emblem: Emblem;
  code: string;
}

function permutations<T>(items: T[]): T[][] {
  return items.length <= 1
    ? [items]
    : items.flatMap((item, index) => permutations(items.filter((_, i) => i !== index)).map((rest) => [item, ...rest]));
}

export function createSafe(random: Random, levers: LeverPuzzle, lamp: LampPuzzle): { puzzle: SafePuzzle; manual: string[] } {
  const colors = Object.keys(LEVER_COLORS) as LeverColor[];
  const digits = sample(random, DIGITS, colors.length);
  const numberOf = (index: number) => digits[colors.indexOf(levers.colors[index])];

  const emblems = Object.keys(EMBLEMS) as Emblem[];
  const orders = sample(random, permutations(Object.keys(PARTS) as Part[]), emblems.length);
  const emblem = pick(random, emblems);

  const values: Record<Part, number> = {
    first: numberOf(levers.answer[0]),
    second: numberOf(levers.answer[1]),
    tenths: Math.floor(lamp.frequency / 10) % 10,
    hundredths: lamp.frequency % 10,
  };

  return {
    puzzle: { emblem, code: orders[emblems.indexOf(emblem)].map((part) => values[part]).join('') },
    manual: [
      '密码是四位数字，由前两个机关的结果拼出来：拉过的两根拉杆，和旋钮最后转到的频率。',
      '',
      '拉杆编号：',
      ...shuffle(random, colors).map((color) => `- ${LEVER_COLORS[color]}色：${digits[colors.indexOf(color)]}`),
      '',
      '柜门上有一个徽记，它决定四位数字的先后：',
      ...shuffle(random, emblems).map(
        (each) => `- ${EMBLEMS[each]}：${orders[emblems.indexOf(each)].map((part) => PARTS[part]).join('、')}`,
      ),
    ],
  };
}
