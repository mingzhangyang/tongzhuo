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

export const MECHANISMS = ['拉杆台', '信号灯', '保险柜'] as const;

/** 房间里的人看到的画面。还没轮到的机关不给内容。 */
export interface FoghornView {
  /** 每判断一次对错加一。动作要带上它，重复发出的动作就不会多记一个叉。 */
  turn: number;
  strikes: number;
  maxStrikes: number;
  /** 正在解第几个机关。等于 3 就是全解开了。 */
  stage: number;
  levers: { colors: LeverColor[]; plaque: number; pulled: number[] };
  lamp: { pattern: LampPattern; tuned: number | null } | null;
  safe: { emblem: Emblem; isOpen: boolean } | null;
  /** 只在结束后给。 */
  answers: { levers: LeverColor[]; frequency: number; code: string } | null;
}

export type FoghornAction =
  | { type: 'pull-lever'; turn: number; index: number }
  | { type: 'tune'; turn: number; frequency: number }
  | { type: 'enter-code'; turn: number; code: string };
