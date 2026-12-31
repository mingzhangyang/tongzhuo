/** 「雾港信号站」里页面和服务器共用的名字和类型。这里没有任何答案。 */
export const FOGHORN_ID = 'foghorn';

export const LEVER_COLORS = { red: '红', blue: '蓝', yellow: '黄', white: '白', green: '绿', black: '黑' } as const;
export type LeverColor = keyof typeof LEVER_COLORS;

export const EMBLEMS = { anchor: '船锚', lighthouse: '灯塔', gull: '海鸥', wheel: '船舵' } as const;
export type Emblem = keyof typeof EMBLEMS;

/** 闪灯的节奏：L 长，S 短，空格是中间停的那一下。 */
export type LampPattern = string;

/** 频率按百分之一存成整数：362 就是 3.62。 */
export const MIN_FREQUENCY = 300;
export const MAX_FREQUENCY = 399;

export function formatFrequency(value: number): string {
  return (value / 100).toFixed(2);
}

/** 铜章上的图案。两两相像，只差一处，所以要问清楚。名字既写进说明书，也给读屏用。 */
export const SEALS = {
  'jelly-three': '三条触手的水母',
  'jelly-five': '五条触手的水母',
  'fish-bones': '只剩骨头的鱼',
  'fish-crown': '戴王冠的鱼',
  'waves-two': '圆圈里有两道波浪',
  'waves-three': '圆圈里有三道波浪',
  'moon-star': '抱着星星的月牙',
  'moon-drop': '抱着水滴的月牙',
  'eye-tear': '流着一滴泪的眼睛',
  'eye-rays': '上面有三道光的眼睛',
  'shell-empty': '空的海螺',
  'shell-snail': '有东西探出头的海螺',
  'hook-star': '挂着星星的鱼钩',
  'hook-heart': '挂着爱心的鱼钩',
  'tail-key': '长着鱼尾巴的钥匙',
  'tail-fork': '长着鱼尾巴的叉子',
} as const;
export type Seal = keyof typeof SEALS;

export const MECHANISMS = { levers: '拉杆台', lamp: '信号灯', chart: '海图桌', safe: '保险柜' } as const;
export type MechanismId = keyof typeof MECHANISMS;

/** 一共有几本值班日志可以收集。 */
export const STORY_COUNT = 4;

/** 一本读完的值班日志。 */
export interface Story {
  id: string;
  title: string;
  /** 开局一页，每解开一个机关一页。 */
  pages: string[];
}

/** 房间里的人看到的画面。还没轮到的机关不给内容。 */
export interface FoghornView {
  /** 每判断一次对错加一。动作要带上它，重复发出的动作就不会多记一个叉。 */
  turn: number;
  strikes: number;
  maxStrikes: number;
  /** 这一局有哪些机关，按先后。 */
  mechanisms: MechanismId[];
  /** 正在解第几个机关。等于机关的个数就是全解开了。 */
  stage: number;
  levers: { colors: LeverColor[]; plaque: number; pulled: number[] };
  lamp: { pattern: LampPattern; tuned: number | null } | null;
  chart: { seals: Seal[]; pressed: number[] } | null;
  safe: { emblem: Emblem; isOpen: boolean } | null;
  /** 只在结束后给。 */
  answers: { levers: LeverColor[]; frequency: number; seals: Seal[]; code: string } | null;
  /** 只在赢了以后给，可以收藏。 */
  story: Story | null;
}

export type FoghornAction =
  | { type: 'pull-lever'; turn: number; index: number }
  | { type: 'tune'; turn: number; frequency: number }
  | { type: 'press-seal'; turn: number; index: number }
  | { type: 'enter-code'; turn: number; code: string };
