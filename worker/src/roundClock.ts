/** 可以停的计时。`runningSince` 是 null 就是停着。 */
export interface RoundClock {
  limitMs: number;
  usedMs: number;
  runningSince: number | null;
}

export function createClock(limitMs: number): RoundClock {
  return { limitMs, usedMs: 0, runningSince: null };
}

/**
 * 把计时推进到 `now`。`runsUntil` 之后的时间不算，因为那时 agent 已经没动静了；
 * 定时器可能来晚，所以要按这个时刻截断，而不是按发现的时刻。
 */
export function advanceClock(clock: RoundClock, now: number, runsUntil: number): RoundClock {
  let { usedMs } = clock;
  if (clock.runningSince !== null) {
    usedMs += Math.max(0, Math.min(now, runsUntil) - clock.runningSince);
  }
  usedMs = Math.min(clock.limitMs, usedMs);
  const isRunning = usedMs < clock.limitMs && now < runsUntil;
  return { ...clock, usedMs, runningSince: isRunning ? now : null };
}

export function isTimeUp(clock: RoundClock): boolean {
  return clock.usedMs >= clock.limitMs;
}

export function stopClock(clock: RoundClock): RoundClock {
  return { ...clock, runningSince: null };
}

export function timeLeft(clock: RoundClock, now: number): number {
  const running = clock.runningSince === null ? 0 : now - clock.runningSince;
  return Math.max(0, clock.limitMs - clock.usedMs - running);
}
