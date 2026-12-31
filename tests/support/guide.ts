import { SEALS, type FoghornView, type Seal } from '../../shared/foghorn';

/**
 * 扮演 agent：手里只有说明书的文字，和搭档在聊天里说的话。
 * 它不用服务器的任何代码，所以它能解开，就说明说明书写得对、这局有解。
 */

const COLOR = '[红蓝黄白绿黑]';

function section(manual: string, title: string): string {
  const parts = manual.split(/【\d】/).slice(1);
  const found = parts.find((part) => part.startsWith(title));
  if (!found) {
    throw new Error(`说明书里没有「${title}」`);
  }
  return found;
}

function holds(condition: string, colors: string[], plaque: number): boolean {
  let match: RegExpMatchArray | null;
  if ((match = condition.match(/^铭牌上是(单|双)数$/))) {
    return plaque % 2 === (match[1] === '单' ? 1 : 0);
  }
  if ((match = condition.match(/^铭牌上的数字大于 (\d)$/))) {
    return plaque > Number(match[1]);
  }
  if ((match = condition.match(new RegExp(`^台上没有(${COLOR})色拉杆$`)))) {
    return !colors.includes(match[1]);
  }
  if ((match = condition.match(new RegExp(`^最(左|右)边那根是(${COLOR})色或(${COLOR})色$`)))) {
    return [match[2], match[3]].includes(match[1] === '左' ? colors[0] : colors[3]);
  }
  if ((match = condition.match(new RegExp(`^(${COLOR})色和(${COLOR})色拉杆都在台上$`)))) {
    return colors.includes(match[1]) && colors.includes(match[2]);
  }
  throw new Error(`看不懂的条件：${condition}`);
}

function firstPull(rule: string, colors: string[]): number {
  const fixed = { 拉最左边那根: 0, 拉左数第二根: 1, 拉左数第三根: 2, 拉最右边那根: 3 }[rule];
  if (fixed !== undefined) {
    return fixed;
  }
  const match = rule.match(new RegExp(`^拉(${COLOR})色那根；没有\\1色就拉最(左|右)边那根$`));
  if (!match) {
    throw new Error(`看不懂的拉法：${rule}`);
  }
  return colors.includes(match[1]) ? colors.indexOf(match[1]) : match[2] === '左' ? 0 : 3;
}

function secondPull(rule: string, first: number): number {
  const rest = [0, 1, 2, 3].filter((index) => index !== first);
  const pulls: Record<string, number> = {
    拉剩下三根里最左边那根: rest[0],
    拉剩下三根里中间那根: rest[1],
    拉剩下三根里最右边那根: rest[2],
    '拉它右边紧挨着的那根；它已经在最右边，就拉最左边那根': first === 3 ? 0 : first + 1,
    '拉它左边紧挨着的那根；它已经在最左边，就拉最右边那根': first === 0 ? 3 : first - 1,
  };
  if (!(rule in pulls)) {
    throw new Error(`看不懂的拉法：${rule}`);
  }
  return pulls[rule];
}

/** 两根拉杆的颜色，按先后。 */
export function solveLevers(manual: string, colors: string[], plaque: number): [string, string] {
  const text = section(manual, '拉杆台');
  const rules = [...text.matchAll(/^\d\. (?:如果(.+?)|上面都不符合)：(.+)。$/gm)];
  const rule = rules.find(([, condition]) => condition === undefined || holds(condition, colors, plaque));
  const first = firstPull(rule![2], colors);
  const next = text.match(new RegExp(`^- 第一根是${colors[first]}色：(.+)。$`, 'm'));
  return [colors[first], colors[secondPull(next![1], first)]];
}

/** 频率，比如 "3.62"。`rhythm` 像 "长短短，停一下，长"。 */
export function solveLamp(manual: string, rhythm: string): string {
  const text = section(manual, '信号灯');
  const words = [...text.matchAll(/^- ([长短]+，停一下，[长短]+)：(.)$/gm)].filter(([, code]) => code === rhythm);
  if (words.length !== 1) {
    throw new Error(`闪码「${rhythm}」查到 ${words.length} 个字`);
  }
  return text.match(new RegExp(`^- ${words[0][2]}：(\\d\\.\\d\\d)$`, 'm'))![1];
}

/** 四枚铜章按先后的顺序。`seals` 是桌上的四个图案。 */
export function solveChart(manual: string, seals: string[]): string[] {
  const text = section(manual, '海图桌');
  const routes = [...text.matchAll(/^- .+线：(.+)$/gm)]
    .map(([, route]) => route.split(' → '))
    .filter((route) => seals.every((seal) => route.includes(seal)));
  if (routes.length !== 1) {
    throw new Error(`有 ${routes.length} 条航线符合：${seals.join('、')}`);
  }
  return routes[0].filter((seal) => seals.includes(seal));
}

export function solveSafe(manual: string, emblem: string, pulled: [string, string], frequency: string): string {
  const text = section(manual, '保险柜');
  const numberOf = (color: string) => text.match(new RegExp(`^- ${color}色：(\\d)$`, 'm'))![1];
  const parts: Record<string, string> = {
    第一根拉杆的编号: numberOf(pulled[0]),
    第二根拉杆的编号: numberOf(pulled[1]),
    频率小数点后第一位: frequency[2],
    频率小数点后第二位: frequency[3],
  };
  const order = text.match(new RegExp(`^- ${emblem}：(.+)$`, 'm'))![1];
  return order.split('、').map((part) => parts[part]).join('');
}

const COLOR_NAMES = { red: '红', blue: '蓝', yellow: '黄', white: '白', green: '绿', black: '黑' } as const;
const SEAL_NAMES: Record<Seal, string> = SEALS;
const EMBLEM_NAMES = { anchor: '船锚', lighthouse: '灯塔', gull: '海鸥', wheel: '船舵' } as const;

/** 扮演房间里的人：把看到的画面说成一句话。 */
export function describeView(view: FoghornView): string {
  const mechanism = view.mechanisms[view.stage];
  if (mechanism === 'levers') {
    return `拉杆从左到右是${view.levers.colors.map((color) => COLOR_NAMES[color]).join('、')}，铭牌是 ${view.levers.plaque}`;
  }
  if (mechanism === 'lamp') {
    return `灯在闪：${view.lamp!.pattern.replaceAll('L', '长').replaceAll('S', '短').replace(' ', '，停一下，')}`;
  }
  if (mechanism === 'chart') {
    return `四枚铜章是：${view.chart!.seals.map((seal) => SEAL_NAMES[seal]).join('、')}`;
  }
  return `柜门上的徽记是${EMBLEM_NAMES[view.safe!.emblem]}`;
}

/** 听到描述，查说明书，说出该怎么做。记着前两关的结果。 */
export class ScriptedGuide {
  private pulled: [string, string] | null = null;
  private frequency = '';

  constructor(private readonly manual: string) {}

  answer(message: string): string {
    let match = message.match(/^拉杆从左到右是(.+)，铭牌是 (\d)$/);
    if (match) {
      this.pulled = solveLevers(this.manual, match[1].split('、'), Number(match[2]));
      return `先拉${this.pulled[0]}色，再拉${this.pulled[1]}色`;
    }
    match = message.match(/^灯在闪：(.+)$/);
    if (match) {
      this.frequency = solveLamp(this.manual, match[1]);
      return `把旋钮转到 ${this.frequency}`;
    }
    match = message.match(/^四枚铜章是：(.+)$/);
    if (match) {
      return `依次按：${solveChart(this.manual, match[1].split('、')).join('、')}`;
    }
    match = message.match(/^柜门上的徽记是(.+)$/);
    if (match) {
      return `密码是 ${solveSafe(this.manual, match[1], this.pulled!, this.frequency)}`;
    }
    return '你看到了什么？';
  }
}
