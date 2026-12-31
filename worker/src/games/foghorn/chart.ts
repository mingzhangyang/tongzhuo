import { SEALS, type Seal } from '../../../../shared/foghorn';
import { sample, shuffle, type Random } from '../random';

export const SEAL_COUNT = 4;
const ROUTE_LENGTH = 6;
const ROUTE_NAMES = ['北风线', '黑礁线', '月牙湾线', '鲸背线', '老渔夫线', '灯下线'] as const;

/** 两两相像的图案：同一行的只差一处。 */
const PAIRS: readonly (readonly [Seal, Seal])[] = [
  ['jelly-three', 'jelly-five'],
  ['fish-bones', 'fish-crown'],
  ['waves-two', 'waves-three'],
  ['moon-star', 'moon-drop'],
  ['eye-tear', 'eye-rays'],
  ['shell-empty', 'shell-snail'],
  ['hook-star', 'hook-heart'],
  ['tail-key', 'tail-fork'],
];

export interface ChartPuzzle {
  /** 桌上的四枚，按位置。 */
  seals: Seal[];
  /** 先后要按的位置，从 0 开始。 */
  answer: number[];
}

export function createChart(random: Random): { puzzle: ChartPuzzle; manual: string[] } {
  const pairs = sample(random, PAIRS, PAIRS.length).map((pair) => shuffle(random, pair));
  const seals = pairs.slice(0, SEAL_COUNT).map(([seal]) => seal);
  const twins = pairs.slice(0, SEAL_COUNT).map(([, twin]) => twin);
  const others = pairs.slice(SEAL_COUNT).flat();

  const right = shuffle(random, [...seals, ...sample(random, others, ROUTE_LENGTH - SEAL_COUNT)]);
  // 四枚里有一枚换成了只差一处的那个：描述得含糊，就会以为这条也对。
  const nearMisses = sample(random, [0, 1, 2, 3], 2).map((swapped) => shuffle(random, [
    ...seals.map((seal, index) => (index === swapped ? twins[index] : seal)),
    ...sample(random, others, ROUTE_LENGTH - SEAL_COUNT),
  ]));
  const farMiss = shuffle(random, [...sample(random, seals, 2), ...sample(random, [...twins, ...others], ROUTE_LENGTH - 2)]);

  const names = sample(random, ROUTE_NAMES, 4);
  return {
    puzzle: { seals, answer: right.filter((seal) => seals.includes(seal)).map((seal) => seals.indexOf(seal)) },
    manual: [
      '桌上有四枚铜章，每枚刻着一个古怪的图案。搭档不知道它们叫什么，只能说像什么，你来认。',
      '有些图案两两相像，只差一处。拿不准就问清楚那一处：几条、几道、挂着什么、有没有。',
      '下面的航线里，只有一条同时有桌上的四个图案。按那条航线从前到后的顺序，把四枚铜章依次按下去。航线上多出来的图案跳过。',
      '',
      ...shuffle(random, [right, ...nearMisses, farMiss])
        .map((route, index) => `- ${names[index]}：${route.map((seal) => SEALS[seal]).join(' → ')}`),
    ],
  };
}
