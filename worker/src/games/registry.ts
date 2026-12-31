import { foghorn } from './foghorn';
import type { GameModule } from './module';

/** 第一阶段只有这一种玩法。 */
export const DEFAULT_GAME = foghorn as GameModule;

const MODULES: readonly GameModule[] = [DEFAULT_GAME];

export function findGame(id: unknown): GameModule | null {
  return MODULES.find((module) => module.id === id) ?? null;
}
