/** 浏览器和房间之间的消息。 */
export type RoomPhase = 'lobby' | 'playing' | 'over';

/** absent：没来过或离开了。active：在。silent：没动静，已停表。quiet：可能停了。 */
export type AgentPresence = 'absent' | 'active' | 'silent' | 'quiet';

export interface SeatView {
  id: string;
  role: string;
  kind: 'person' | 'agent';
  name: string;
  isPresent: boolean;
  /** 只有 agent 座位有。 */
  agent?: { presence: AgentPresence; hasJoined: boolean };
}

export interface ClockView {
  limitMs: number;
  leftMs: number;
  isRunning: boolean;
}

export interface RoomView {
  roomId: string;
  phase: RoomPhase;
  game: { id: string; title: string };
  yourSeat: string;
  seats: SeatView[];
  clock: ClockView;
  canStart: boolean;
  /** 玩法模块给这个座位的画面，开局前是 null。 */
  view: unknown;
  result: { won: boolean; reason: string } | null;
}

export interface ChatMessage {
  /** 从 1 开始，一条加一。 */
  id: number;
  /** system 是房间里发生的事，note 是翻到的一页故事。 */
  kind: 'person' | 'agent' | 'system' | 'note';
  seatId: string | null;
  name: string;
  text: string;
  at: number;
}

export type ClientMessage =
  | { type: 'join'; name: string; token: string }
  | { type: 'rename'; name: string }
  | { type: 'chat'; text: string }
  | { type: 'invite-agent' }
  /** 作废现在的邀请码，换一个新的。已经坐下的 agent 也要重新入座。 */
  | { type: 'replace-agent' }
  | { type: 'start' }
  | { type: 'act'; action: unknown };

export type ServerMessage =
  | { type: 'room'; room: RoomView }
  | { type: 'history'; messages: ChatMessage[] }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'invite'; code: string }
  | { type: 'error'; code: ErrorCode };

export type ErrorCode =
  | 'invalid-message'
  | 'not-joined'
  | 'room-full'
  | 'rate-limited'
  | 'chat-full'
  | 'message-too-long'
  | 'cannot-start'
  | 'not-playing'
  | 'invite-unavailable'
  | 'invalid-action'
  | 'stale-action';

export const CLOSE_CODES = {
  /** 同一个人在别处又连上了，旧的页面不要再重连。 */
  replaced: 4001,
  /** 连上后一直没有入座，给别人让位。 */
  joinTimeout: 4002,
  roomFull: 4003,
} as const;

/** 纯文本心跳，由运行时直接回答，不会叫醒休眠的房间。 */
export const HEARTBEAT_REQUEST = 'ping';
export const HEARTBEAT_RESPONSE = 'pong';

const TOKEN_PATTERN = /^[A-Za-z0-9-]{16,64}$/;

/** 浏览器记着的匿名身份，等于这个人的钥匙，不能发给别人。 */
export function isPersonToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

export function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
