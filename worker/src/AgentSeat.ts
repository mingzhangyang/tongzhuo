import { isAgentSecret } from '../../shared/agentCode';
import { AGENT, CHAT } from '../../shared/config';
import { isObjectRecord, type AgentPresence } from '../../shared/protocol';
import { SlidingWindowRateLimiter } from './rateLimiter';

const DEFAULT_NAME = 'agent';
const SECRET_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const SECRET_LENGTH = 32;

/** request：邀请它的人说的，要回答。overheard：别人说的，只当参考。event：房间里发生的事。 */
export type InboxKind = 'request' | 'overheard' | 'event';

export interface InboxItem {
  kind: InboxKind;
  from: string;
  text: string;
  /** 已经跟着某次回答发出去过。那次回答可能丢了，所以要回答的消息会一直带着，直到 agent 说话。 */
  shown: boolean;
}

interface AgentSeatState {
  id: string;
  role: string;
  secret: string;
  /** 邀请它的那个座位。agent 只把这个人的话当成请求。 */
  inviterSeat: string;
  name: string;
  joinedAt: number | null;
  lastSeenAt: number;
  /** 最近一分钟里每次调用的时刻。存盘是因为房间一休眠就会忘，限速就不管用了。 */
  calls?: number[];
  inbox: InboxItem[];
  /** 现在还能说几条。 */
  replies: number;
}

function createSecret(): string {
  const values = crypto.getRandomValues(new Uint32Array(SECRET_LENGTH));
  return Array.from(values, (value) => SECRET_ALPHABET[value % SECRET_ALPHABET.length]).join('');
}

/** 不在第一个不同的字符处停下，免得比对用的时间透露信息。 */
export function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) {
    difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return difference === 0;
}

export function normalizeName(input: unknown, fallback: string): string {
  const name = typeof input === 'string' ? input.replace(/\s+/g, ' ').trim() : '';
  return [...name].slice(0, 20).join('') || fallback;
}

/** agent 写的话。太长就截断，因为退回去要多花它一次调用。 */
export function normalizeAgentText(input: unknown): string {
  const text = typeof input === 'string' ? input.trim() : '';
  return text.length > CHAT.maxLength ? `${text.slice(0, CHAT.maxLength - 1)}…` : text;
}

/** 留给 agent 的座位。它通过 HTTP 来玩，没有常连接，所以靠它一直在调用来判断在不在。 */
export class AgentSeat {
  /** 正开着的「等消息」最晚开到什么时候，没有就是 -Infinity。等着的时候一定在。不存盘，由房间按还开着的连接来定。 */
  waitingUntil = -Infinity;

  private constructor(private readonly state: AgentSeatState) {}

  static reserve(id: string, role: string, inviterSeat: string, now: number): AgentSeat {
    return new AgentSeat({
      id, role, inviterSeat, secret: createSecret(), name: DEFAULT_NAME, joinedAt: null, lastSeenAt: now, inbox: [], replies: 0,
    });
  }

  static restore(stored: unknown): AgentSeat | null {
    return isObjectRecord(stored) && typeof stored.id === 'string' && isAgentSecret(stored.secret)
      ? new AgentSeat(stored as unknown as AgentSeatState)
      : null;
  }

  serialize(): AgentSeatState {
    return this.state;
  }

  get id(): string { return this.state.id; }
  get role(): string { return this.state.role; }
  get name(): string { return this.state.name; }
  get secret(): string { return this.state.secret; }
  get inviterSeat(): string { return this.state.inviterSeat; }
  get replies(): number { return this.state.replies; }
  get hasJoined(): boolean { return this.state.joinedAt !== null; }

  matches(secret: string): boolean {
    return sameSecret(this.state.secret, secret);
  }

  join(name: unknown, now: number): void {
    this.state.name = normalizeName(name, DEFAULT_NAME);
    this.state.joinedAt ??= now;
    this.state.lastSeenAt = now;
  }

  /** 算上这一次，有没有超过每分钟的次数。 */
  allowCall(now: number): boolean {
    this.state.calls ??= [];
    return new SlidingWindowRateLimiter({ maxRequests: AGENT.maxCallsPerMinute, windowMs: 60_000 }, this.state.calls).allow(now);
  }

  leave(): void {
    this.state.joinedAt = null;
  }

  touch(now: number): void {
    this.state.lastSeenAt = now;
  }

  /** 到这个时刻为止都算有动静。 */
  private get seenUntil(): number {
    return Math.max(this.state.lastSeenAt, this.waitingUntil);
  }

  presence(now: number): AgentPresence {
    if (!this.hasJoined) {
      return 'absent';
    }
    const idle = now - this.seenUntil;
    return idle >= AGENT.awayAfterMs ? 'absent'
      : idle >= AGENT.quietAfterMs ? 'quiet'
        : idle >= AGENT.silentAfterMs ? 'silent'
          : 'active';
  }

  /** 如果它不再调用，到什么时候算没动静。 */
  activeUntil(): number {
    return this.hasJoined ? this.seenUntil + AGENT.silentAfterMs : -Infinity;
  }

  /** 如果它不再调用，在场状态下一次什么时候变。 */
  nextPresenceChange(now: number): number {
    if (!this.hasJoined) {
      return Infinity;
    }
    const changes = [AGENT.silentAfterMs, AGENT.quietAfterMs, AGENT.awayAfterMs].map((ms) => this.seenUntil + ms);
    return changes.find((at) => at > now) ?? Infinity;
  }

  hear(kind: InboxKind, from: string, text: string): void {
    this.state.inbox = [...this.state.inbox, { kind, from, text, shown: false }].slice(-AGENT.maxPendingMessages);
  }

  allowReplies(count: number): void {
    this.state.replies = count;
  }

  hasNews(): boolean {
    return this.state.inbox.some((item) => !item.shown);
  }

  /** 跟着这次回答一起发出去的东西。只有要回答的消息会留着，直到它说话。 */
  showInbox(): InboxItem[] {
    const items = this.state.inbox;
    this.state.inbox = items.filter((item) => item.kind === 'request').map((item) => ({ ...item, shown: true }));
    return items;
  }

  /** 它说话了，看过的消息就算回答了。 */
  noteReply(): void {
    this.state.replies = Math.max(0, this.state.replies - 1);
    this.state.inbox = this.state.inbox.filter((item) => !item.shown);
  }
}
