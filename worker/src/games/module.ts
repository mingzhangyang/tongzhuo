/**
 * 玩法模块。房间只管座位、聊天、计时和掉线，不懂任何规则；
 * 规则都在这里。加一种玩法，就是多写一个模块。
 */
export type SeatKind = 'person' | 'agent';

export interface RoleSpec {
  id: string;
  kind: SeatKind;
  /** 有几个这样的座位。都坐满才能开局。 */
  seats: number;
}

export interface ChatPolicy {
  /** agent 每收到一条消息最多回几条。 */
  agentRepliesPerMessage: number;
  /** 没有人说话时，agent 们最多连说几条。 */
  maxAgentRun: number;
}

export interface GameResult {
  won: boolean;
  reason: string;
}

export type ActOutcome<State> =
  /** `events` 是房间里所有人都能知道的事，不能写只有某个座位才该知道的细节。`note` 是翻到的一页故事。 */
  | { state: State; events: string[]; note?: string }
  | { error: string };

export interface GameModule<State = unknown> {
  id: string;
  title: string;
  roles: readonly RoleSpec[];
  chat: ChatPolicy;
  clock: { limitMs: number; pauseWhileAgentIsSilent: boolean };
  /** 同一个种子总是生成同一局。种子等于答案，绝不能发给任何座位。 */
  create(seed: string): State;
  /** 开局时念给所有人听的一段故事。没有就返回 null。 */
  openingNote(state: State): string | null;
  /** 这个座位能看到的画面，会原样发到浏览器。 */
  viewFor(state: State, role: string): unknown;
  /** 只发给这个座位的文字资料，比如说明书。没有就返回 null。 */
  handoutFor(state: State, role: string): string | null;
  /** 给 agent 看的进度，并进 get_status 的回答。 */
  agentStatus(state: State): Record<string, unknown>;
  act(state: State, role: string, action: unknown): ActOutcome<State>;
  timeUp(state: State): State;
  result(state: State): GameResult | null;
}
