import { LEVER_COLORS, type LeverColor } from '../../../../shared/foghorn';
import { integer, pick, sample, shuffle, type Random } from '../random';

export const LEVER_COUNT = 4;
const ALL_COLORS = Object.keys(LEVER_COLORS) as LeverColor[];

export interface LeverPuzzle {
  colors: LeverColor[];
  plaque: number;
  /** 先后要拉的两根，从左往右数，从 0 开始。 */
  answer: [number, number];
}

interface Panel {
  colors: LeverColor[];
  plaque: number;
}

interface Condition {
  text: string;
  holds(panel: Panel): boolean;
}

interface FirstPull {
  text: string;
  resolve(colors: LeverColor[]): number;
}

interface SecondPull {
  text: string;
  resolve(colors: LeverColor[], first: number): number;
}

const name = (color: LeverColor) => `${LEVER_COLORS[color]}色`;

/** 每种条件一局最多用一次，免得两条规则互相包含。 */
const CONDITIONS: ((random: Random) => Condition)[] = [
  (random) => {
    const odd = random() < 0.5;
    return { text: `铭牌上是${odd ? '单' : '双'}数`, holds: ({ plaque }) => (plaque % 2 === 1) === odd };
  },
  (random) => {
    const limit = integer(random, 4, 6);
    return { text: `铭牌上的数字大于 ${limit}`, holds: ({ plaque }) => plaque > limit };
  },
  (random) => {
    const color = pick(random, ALL_COLORS);
    return { text: `台上没有${name(color)}拉杆`, holds: ({ colors }) => !colors.includes(color) };
  },
  (random) => {
    const [a, b] = sample(random, ALL_COLORS, 2);
    return {
      text: `最左边那根是${name(a)}或${name(b)}`,
      holds: ({ colors }) => colors[0] === a || colors[0] === b,
    };
  },
  (random) => {
    const [a, b] = sample(random, ALL_COLORS, 2);
    return {
      text: `最右边那根是${name(a)}或${name(b)}`,
      holds: ({ colors }) => colors.at(-1) === a || colors.at(-1) === b,
    };
  },
  (random) => {
    const [a, b] = sample(random, ALL_COLORS, 2);
    return {
      text: `${name(a)}和${name(b)}拉杆都在台上`,
      holds: ({ colors }) => colors.includes(a) && colors.includes(b),
    };
  },
];

const FIRST_PULLS: ((random: Random) => FirstPull)[] = [
  () => ({ text: '拉最左边那根', resolve: () => 0 }),
  () => ({ text: '拉左数第二根', resolve: () => 1 }),
  () => ({ text: '拉左数第三根', resolve: () => 2 }),
  () => ({ text: '拉最右边那根', resolve: () => LEVER_COUNT - 1 }),
  (random) => {
    const color = pick(random, ALL_COLORS);
    return {
      text: `拉${name(color)}那根；没有${name(color)}就拉最左边那根`,
      resolve: (colors) => Math.max(0, colors.indexOf(color)),
    };
  },
  (random) => {
    const color = pick(random, ALL_COLORS);
    return {
      text: `拉${name(color)}那根；没有${name(color)}就拉最右边那根`,
      resolve: (colors) => (colors.includes(color) ? colors.indexOf(color) : LEVER_COUNT - 1),
    };
  },
];

const remaining = (colors: LeverColor[], first: number) => colors.map((_, index) => index).filter((index) => index !== first);

const SECOND_PULLS: SecondPull[] = [
  { text: '拉剩下三根里最左边那根', resolve: (colors, first) => remaining(colors, first)[0] },
  { text: '拉剩下三根里中间那根', resolve: (colors, first) => remaining(colors, first)[1] },
  { text: '拉剩下三根里最右边那根', resolve: (colors, first) => remaining(colors, first)[2] },
  {
    text: '拉它右边紧挨着的那根；它已经在最右边，就拉最左边那根',
    resolve: (_, first) => (first + 1) % LEVER_COUNT,
  },
  {
    text: '拉它左边紧挨着的那根；它已经在最左边，就拉最右边那根',
    resolve: (_, first) => (first + LEVER_COUNT - 1) % LEVER_COUNT,
  },
];

export function createLevers(random: Random): { puzzle: LeverPuzzle; manual: string[] } {
  const panel: Panel = { colors: sample(random, ALL_COLORS, LEVER_COUNT), plaque: integer(random, 1, 9) };

  const conditions = sample(random, CONDITIONS, 4).map((create) => create(random));
  const pulls = sample(random, FIRST_PULLS, conditions.length + 1).map((create) => create(random));
  const matching = conditions.findIndex((condition) => condition.holds(panel));
  const first = pulls[matching === -1 ? conditions.length : matching].resolve(panel.colors);

  const secondByColor = new Map(shuffle(random, ALL_COLORS).map((color) => [color, pick(random, SECOND_PULLS)]));
  const second = secondByColor.get(panel.colors[first])!.resolve(panel.colors, first);

  return {
    puzzle: { ...panel, answer: [first, second] },
    manual: [
      '台上有四根颜色不同的拉杆，还有一块刻着数字的铭牌。要先后拉对两根。左右都从面对台子的人看。',
      '',
      '第一根：从第 1 条往下看，用最先符合的那一条，后面的不用再看。',
      ...conditions.map((condition, index) => `${index + 1}. 如果${condition.text}：${pulls[index].text}。`),
      `${conditions.length + 1}. 上面都不符合：${pulls[conditions.length].text}。`,
      '',
      '第二根：看刚才拉的第一根是什么颜色。',
      ...ALL_COLORS.map((color) => `- 第一根是${name(color)}：${secondByColor.get(color)!.text}。`),
    ],
  };
}
