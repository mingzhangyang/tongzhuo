import type { LampPattern } from '../../../shared/foghorn';

/** 每一下都慢于每秒三次，避免快速闪烁让人不适。 */
export const FLASH = { short: 320, long: 1_100, gap: 420, pause: 1_500, repeat: 3_400 } as const;

export interface FlashStep {
  isOn: boolean;
  ms: number;
}

/** 把节奏变成一串亮灭。整串从头再来，之间隔得最久。 */
export function flashSteps(pattern: LampPattern): FlashStep[] {
  const steps: FlashStep[] = [];
  [...pattern].forEach((mark, index) => {
    if (mark === ' ') {
      return;
    }
    steps.push({ isOn: true, ms: mark === 'L' ? FLASH.long : FLASH.short });
    const next = pattern[index + 1];
    steps.push({ isOn: false, ms: next === undefined ? FLASH.repeat : next === ' ' ? FLASH.pause : FLASH.gap });
  });
  return steps;
}

export function describeRhythm(pattern: LampPattern): string {
  return pattern.replaceAll('L', '长').replaceAll('S', '短').replace(' ', '，停一下，');
}
