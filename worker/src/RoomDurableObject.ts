import { formatAgentCode } from '../../shared/agentCode';
import { AGENT, CHAT, ROOM_TTL_MS } from '../../shared/config';
import {
  CLOSE_CODES,
  HEARTBEAT_REQUEST,
  HEARTBEAT_RESPONSE,
  isObjectRecord,
  isPersonToken,
  type AgentPresence,
  type ChatMessage,
  type ErrorCode,
  type RoomPhase,
  type RoomView,
  type ServerMessage,
} from '../../shared/protocol';
import { AGENT_REQUEST_PATH, AGENT_WAIT_PATH, WAIT_IS_OVER } from './agentCall';
import { AgentSeat, normalizeAgentText, normalizeName, sameSecret } from './AgentSeat';
import type { Env } from './env';
import type { GameModule } from './games/module';
import { createSeed } from './games/random';
import { DEFAULT_GAME, findGame } from './games/registry';
import type { AgentRoomRequest, AgentRoomResponse } from './mcp';
import { SlidingWindowRateLimiter } from './rateLimiter';
import { advanceClock, createClock, isTimeUp, stopClock, timeLeft, type RoundClock } from './roundClock';

const ROOM_KEY = 'room';
const AGENTS_KEY = 'agents';
const CHAT_PREFIX = 'chat:';
/** 贴在 agent 的连接上，和浏览器的分开。 */
const AGENT_TAG = 'agent';
const MAX_PENDING_SOCKETS = 8;
const MAX_FRAME_LENGTH = 8_192;
const MAX_FRAMES_PER_TEN_SECONDS = 60;

interface PersonSeat {
  id: string;
  role: string;
  name: string;
  /** 这个人的钥匙，绝不发给别人。 */
  token: string;
  /** 断开的时刻。null 就是在线。 */
  awaySince: number | null;
}

interface RoomState {
  roomId: string;
  gameId: string;
  phase: RoomPhase;
  /** 玩法模块自己的状态，房间看不懂也不看。里面有答案。 */
  game: unknown;
  clock: RoundClock;
  persons: PersonSeat[];
  /** 没有人说话时，agent 们已经连说了几条。 */
  agentRun: number;
  /** 上次告诉页面的在场情况。变了才要再发。跟着存盘，免得每次休眠醒来都重发一遍。 */
  shownPresence: string;
  expiresAt: number;
}

interface Session {
  roomId: string;
  /** 入座后才有。 */
  seatId: string | null;
}

/** 替 agent 等消息的一条连接。内容写在连接上，房间休眠后醒来还认得。 */
interface AgentWait {
  secret: string;
  /** 最晚等到什么时候。 */
  until: number;
}

interface Limiters {
  frames: SlidingWindowRateLimiter;
  chat: SlidingWindowRateLimiter;
}

/**
 * 一个房间。只管座位、聊天、计时和掉线；规则都交给玩法模块。
 * 座位按多人多 agent 存，能坐几个由玩法模块的 `roles` 说了算。
 */
export class RoomDurableObject {
  private room: RoomState | null = null;
  private agents: AgentSeat[] = [];
  private messages: ChatMessage[] = [];
  private readonly sessions = new Map<WebSocket, Session>();
  private readonly limiters = new Map<WebSocket, Limiters>();
  private readonly agentLimiters = new Map<string, SlidingWindowRateLimiter>();
  /** 正等着消息的 agent 调用。有了回答就拿掉。 */
  private readonly waits = new Map<WebSocket, AgentWait>();
  private queue: Promise<unknown> = Promise.resolve();
  private saved = { room: '', agents: '' };
  private savedMessages = 0;
  private alarmAt: number | null = null;

  constructor(private readonly ctx: DurableObjectState, _env: Env) {
    void ctx.blockConcurrencyWhile(async () => {
      this.room = await ctx.storage.get<RoomState>(ROOM_KEY) ?? null;
      const agents = await ctx.storage.get<unknown[]>(AGENTS_KEY) ?? [];
      this.agents = agents.map(AgentSeat.restore).filter((seat) => seat !== null);
      this.messages = [...(await ctx.storage.list<ChatMessage>({ prefix: CHAT_PREFIX })).values()];
      this.savedMessages = this.messages.length;
      this.saved = { room: JSON.stringify(this.room), agents: JSON.stringify(this.agents.map((seat) => seat.serialize())) };
      for (const ws of ctx.getWebSockets()) {
        const attached = ws.deserializeAttachment() as Session | AgentWait | null;
        if (attached && 'secret' in attached) {
          this.waits.set(ws, attached);
        } else if (attached) {
          this.sessions.set(ws, attached);
        }
      }
      this.updateWaiting();
      // 部署或崩溃会断开所有连接，却不会通知房间。
      const seated = new Set([...this.sessions.values()].map((session) => session.seatId));
      this.room?.persons.forEach((person) => {
        if (person.awaySince === null && !seated.has(person.id)) {
          person.awaySince = Date.now();
        }
      });
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(HEARTBEAT_REQUEST, HEARTBEAT_RESPONSE));
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === AGENT_REQUEST_PATH) {
      return Response.json(await this.handleAgentRequest(await request.json()));
    }
    const { 0: client, 1: server } = new WebSocketPair();
    if (url.pathname === AGENT_WAIT_PATH) {
      this.openAgentCall(server);
    } else {
      this.openSession(server, url.pathname.split('/').at(-1) ?? '');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  /** 接下一个连接。它要发 `join` 才算进房间。 */
  openSession(ws: WebSocket, roomId: string): void {
    const pending = [...this.sessions].filter(([, session]) => !session.seatId);
    for (const [old] of pending.slice(0, Math.max(0, pending.length - MAX_PENDING_SOCKETS + 1))) {
      this.dropSocket(old, CLOSE_CODES.joinTimeout, 'join-timeout');
    }
    this.ctx.acceptWebSocket(ws);
    const session: Session = { roomId, seatId: null };
    ws.serializeAttachment(session);
    this.sessions.set(ws, session);
  }

  /** 接下 agent 的一次要等消息的调用。调用的内容跟着第一条消息来。 */
  openAgentCall(ws: WebSocket): void {
    this.ctx.acceptWebSocket(ws, [AGENT_TAG]);
  }

  // ---- 浏览器发来的消息 ----

  webSocketMessage(ws: WebSocket, frame: string | ArrayBuffer): void {
    if (this.ctx.getTags(ws).includes(AGENT_TAG)) {
      void this.handleAgentFrame(ws, frame as string);
      return;
    }
    const session = this.sessions.get(ws);
    if (!session) {
      return;
    }
    if (!this.limitersOf(ws).frames.allow()) {
      this.send(ws, { type: 'error', code: 'rate-limited' });
      return;
    }
    const message = this.parseFrame(frame);
    if (!message) {
      this.send(ws, { type: 'error', code: 'invalid-message' });
      return;
    }
    void this.run(async (now) => {
      if (this.sessions.get(ws) !== session) {
        return;
      }
      const error = this.handleMessage(ws, session, message, now);
      if (error) {
        this.send(ws, { type: 'error', code: error });
      }
    });
  }

  private parseFrame(frame: string | ArrayBuffer): Record<string, unknown> | null {
    if (typeof frame !== 'string' || frame.length > MAX_FRAME_LENGTH) {
      return null;
    }
    try {
      const value: unknown = JSON.parse(frame);
      return isObjectRecord(value) ? value : null;
    } catch {
      return null;
    }
  }

  private handleMessage(ws: WebSocket, session: Session, message: Record<string, unknown>, now: number): ErrorCode | void {
    if (message.type === 'join') {
      return this.handleJoin(ws, session, message, now);
    }
    const room = this.room;
    const person = room?.persons.find((seat) => seat.id === session.seatId);
    if (!room || !person) {
      return 'not-joined';
    }
    switch (message.type) {
      case 'rename':
        person.name = normalizeName(message.name, person.name);
        return this.sync(now);
      case 'chat':
        return this.handleChat(ws, person, message.text, now);
      case 'invite-agent':
        return this.handleInvite(ws, room, person, false, now);
      case 'replace-agent':
        return this.handleInvite(ws, room, person, true, now);
      case 'start':
        return this.handleStart(room, now);
      case 'act':
        return this.handleAct(room, person, message.action, now);
      default:
        return 'invalid-message';
    }
  }

  private handleJoin(ws: WebSocket, session: Session, message: Record<string, unknown>, now: number): ErrorCode | void {
    if (session.seatId || !isPersonToken(message.token)) {
      return 'invalid-message';
    }
    const { token } = message;
    this.room ??= {
      roomId: session.roomId,
      gameId: DEFAULT_GAME.id,
      phase: 'lobby',
      game: null,
      clock: createClock(DEFAULT_GAME.clock.limitMs),
      persons: [],
      agentRun: 0,
      shownPresence: '',
      expiresAt: 0,
    };
    const { persons } = this.room;
    let person = persons.find((seat) => sameSecret(seat.token, token));
    if (person) {
      // 手机换网络后，旧连接可能好几分钟都看着像活的。
      for (const [old, other] of this.sessions) {
        if (other.seatId === person.id) {
          this.dropSocket(old, CLOSE_CODES.replaced, 'replaced');
        }
      }
    } else {
      const role = this.module.roles.find(({ id, kind, seats }) =>
        kind === 'person' && persons.filter((seat) => seat.role === id).length < seats);
      if (!role) {
        this.send(ws, { type: 'error', code: 'room-full' });
        this.dropSocket(ws, CLOSE_CODES.roomFull, 'room-full');
        return;
      }
      person = { id: `p${persons.length + 1}`, role: role.id, name: '', token, awaySince: null };
      persons.push(person);
    }
    person.name = normalizeName(message.name, person.name || '玩家');
    person.awaySince = null;
    session.seatId = person.id;
    ws.serializeAttachment(session);
    this.keepRoom(now);
    this.send(ws, { type: 'history', messages: this.messages });
    this.sync(now);
  }

  private handleChat(ws: WebSocket, person: PersonSeat, input: unknown, now: number): ErrorCode | void {
    const text = typeof input === 'string' ? input.trim() : '';
    if (!text) {
      return 'invalid-message';
    }
    if (text.length > CHAT.maxLength) {
      return 'message-too-long';
    }
    if (this.isChatFull()) {
      return 'chat-full';
    }
    if (!this.limitersOf(ws).chat.allow(now)) {
      return 'rate-limited';
    }
    this.post({ kind: 'person', seatId: person.id, name: person.name, text }, now);
    this.room!.agentRun = 0;
    const { agentRepliesPerMessage, maxAgentRun } = this.module.chat;
    for (const agent of this.agents) {
      const isInviter = agent.inviterSeat === person.id;
      // 别人的话也让它听见，但标明来源，不当成给它的请求。
      agent.hear(isInviter ? 'request' : 'overheard', person.name, text);
      if (isInviter) {
        agent.allowReplies(Math.min(agent.replies + agentRepliesPerMessage, maxAgentRun));
      }
    }
  }

  private handleInvite(ws: WebSocket, room: RoomState, person: PersonSeat, isNew: boolean, now: number): ErrorCode | void {
    const role = this.module.roles.find(({ kind }) => kind === 'agent');
    if (!role || room.phase === 'over') {
      return 'invite-unavailable';
    }
    let index = this.agents.findIndex((seat) => seat.inviterSeat === person.id);
    if (index === -1) {
      if (this.agents.filter((seat) => seat.role === role.id).length >= role.seats) {
        return 'invite-unavailable';
      }
      index = this.agents.length;
    }
    const current: AgentSeat | undefined = this.agents[index];
    if (!current || isNew) {
      if (current?.hasJoined) {
        this.announce(`「${current.name}」的邀请码作废了，座位空了出来。`, now);
      }
      this.agents[index] = AgentSeat.reserve(current?.id ?? `a${index + 1}`, role.id, person.id, now);
      this.settleClock(now);
      this.sync(now);
    }
    this.send(ws, { type: 'invite', code: formatAgentCode(room.roomId, this.agents[index].secret) });
  }

  private canStart(room: RoomState, now: number): boolean {
    return room.phase === 'lobby' && this.module.roles.every(({ id, kind, seats }) => {
      const taken = kind === 'person'
        ? room.persons.filter((seat) => seat.role === id)
        : this.agents.filter((seat) => seat.role === id && seat.presence(now) !== 'absent');
      return taken.length === seats;
    });
  }

  private handleStart(room: RoomState, now: number): ErrorCode | void {
    if (!this.canStart(room, now)) {
      return 'cannot-start';
    }
    room.game = this.module.create(createSeed());
    room.phase = 'playing';
    room.clock = createClock(this.module.clock.limitMs);
    this.settleClock(now);
    this.announce('开始了，计时开始。', now);
    this.announceNote(this.module.openingNote(room.game), now);
    this.sync(now);
  }

  private handleAct(room: RoomState, person: PersonSeat, action: unknown, now: number): ErrorCode | void {
    if (room.phase !== 'playing') {
      return 'not-playing';
    }
    const outcome = this.module.act(room.game, person.role, action);
    if ('error' in outcome) {
      return outcome.error === 'stale-action' ? 'stale-action' : 'invalid-action';
    }
    room.game = outcome.state;
    outcome.events.forEach((event) => this.announce(event, now));
    this.announceNote(outcome.note, now);
    this.finishIfOver(room);
    this.sync(now);
  }

  webSocketClose(ws: WebSocket): void {
    this.handleDisconnect(ws);
  }

  webSocketError(ws: WebSocket): void {
    this.handleDisconnect(ws);
  }

  private handleDisconnect(ws: WebSocket): void {
    const wait = this.waits.get(ws);
    if (wait) {
      // agent 那头断了。还没给它的消息都留着，下次调用再给。
      this.waits.delete(ws);
      void this.run(async (now) => {
        this.findAgent(wait.secret)?.touch(now);
        this.updateWaiting();
      });
      return;
    }
    const session = this.sessions.get(ws);
    this.forgetSocket(ws);
    if (session?.seatId) {
      void this.run(async (now) => {
        // 也许已经从新的连接回来了。
        const isBack = [...this.sessions.values()].some((other) => other.seatId === session.seatId);
        const person = this.room?.persons.find((seat) => seat.id === session.seatId);
        if (person && !isBack) {
          person.awaySince = now;
          this.keepRoom(now);
          this.sync(now);
        }
      });
    }
  }

  // ---- agent 的调用 ----

  /** 一次不用等的调用。 */
  async handleAgentRequest(request: AgentRoomRequest): Promise<AgentRoomResponse> {
    if (!this.findAgent(request.secret)) {
      // 不进队列：那会给一个可能根本不存在的房间存东西。
      return { error: 'invalid-code' };
    }
    return this.run((now) => this.handleAgentCommand(request, now));
  }

  /** 一次要等的调用：先来的是调用的内容，到点了再来一个 `WAIT_IS_OVER`。 */
  private async handleAgentFrame(ws: WebSocket, frame: string): Promise<void> {
    try {
      if (frame === WAIT_IS_OVER) {
        await this.run(async (now) => {
          const wait = this.waits.get(ws);
          if (wait) {
            wait.until = now;
          }
        });
        return;
      }
      const request = JSON.parse(frame) as AgentRoomRequest;
      const refusal = this.findAgent(request.secret)
        ? await this.run((now) => this.startWaiting(ws, request, now))
        : { error: 'invalid-code' };
      if (refusal) {
        this.answerCall(ws, refusal);
      }
    } catch {
      // 出错的原因 `run` 已经记下了。关掉连接，让 Worker 那头别再等。
      this.dropSocket(ws, 1011, 'failed');
    }
  }

  /** 做完该做的事，然后让这条连接等着。不能等就返回原因。 */
  private async startWaiting(ws: WebSocket, request: AgentRoomRequest, now: number): Promise<AgentRoomResponse | null> {
    const response = await this.handleAgentCommand(request, now);
    if (response.error) {
      return response;
    }
    const wait: AgentWait = { secret: request.secret, until: now + AGENT.waitMs };
    ws.serializeAttachment(wait);
    this.waits.set(ws, wait);
    this.updateWaiting();
    return null;
  }

  /** 每做完一件事就看一遍：谁等到了消息，谁不用再等了。这样消息刚好在开始等的时候来，也不会漏。 */
  private async finishWaits(now: number): Promise<[WebSocket, AgentRoomResponse][]> {
    const answers: [WebSocket, AgentRoomResponse][] = [];
    for (const [ws, { secret, until }] of this.waits) {
      const agent = this.findAgent(secret);
      if (agent?.hasJoined && !agent.hasNews() && this.room?.phase !== 'over' && now < until) {
        continue;
      }
      this.waits.delete(ws);
      this.updateWaiting();
      answers.push([ws, await this.handleAgentCommand({ op: 'state', secret }, now, false)]);
    }
    return answers;
  }

  private answerCall(ws: WebSocket, response: AgentRoomResponse): void {
    try {
      // 连接关掉后可能还会留一会儿，别让休眠醒来的房间以为它还在等。
      ws.serializeAttachment(null);
      ws.send(JSON.stringify(response));
      ws.close(1000);
    } catch {
      // 那头已经断了。
    }
  }

  private updateWaiting(): void {
    for (const agent of this.agents) {
      const until = [...this.waits.values()].filter(({ secret }) => agent.matches(secret)).map((wait) => wait.until);
      agent.waitingUntil = Math.max(-Infinity, ...until);
    }
  }

  /** `isNewCall` 为 false 时是等着的调用有了结果，不再计入限速。 */
  private async handleAgentCommand(request: AgentRoomRequest, now: number, isNewCall = true): Promise<AgentRoomResponse> {
    const agent = this.findAgent(request.secret);
    const room = this.room;
    if (!agent || !room) {
      return { error: 'invalid-code' };
    }
    if (isNewCall && !this.agentLimiter(agent.id).allow(now)) {
      return { error: 'rate-limited' };
    }

    if (request.op === 'join') {
      const isNew = !agent.hasJoined;
      agent.join(request.name, now);
      if (isNew) {
        this.announce(`「${agent.name}」坐下了。`, now, agent);
        agent.allowReplies(Math.max(agent.replies, 1));
        this.keepRoom(now);
      }
      this.settleClock(now);
      this.sync(now);
      return { state: this.answerAgent(room, agent, now) };
    }
    if (!agent.hasJoined) {
      return { error: 'not-joined' };
    }

    agent.touch(now);
    this.settleClock(now);
    this.syncIfPresenceChanged(now);
    switch (request.op) {
      case 'manual': {
        const manual = room.game === null ? null : this.module.handoutFor(room.game, agent.role);
        return manual ? { manual, state: this.answerAgent(room, agent, now) } : { error: 'not-started' };
      }
      case 'say': {
        const error = this.agentSays(room, agent, normalizeAgentText(request.text), now);
        if (!error && request.wait !== false) {
          // 接着就要等消息。这里先看的话，它思考时到的消息会被当成看过了，白等一场。
          return {};
        }
        return { ...(error && { error }), state: this.answerAgent(room, agent, now) };
      }
      case 'wait':
        // 同上，等到了再看。
        return {};
      case 'leave':
        agent.leave();
        this.settleClock(now);
        this.announce(`「${agent.name}」离开了座位。`, now, agent);
        this.sync(now);
        return { state: { phase: room.phase, left: true } };
      default:
        return { state: this.answerAgent(room, agent, now) };
    }
  }

  private agentSays(room: RoomState, agent: AgentSeat, text: string, now: number): string | undefined {
    if (!text) {
      return 'empty-message';
    }
    if (this.isChatFull()) {
      return 'chat-full';
    }
    if (agent.replies <= 0 || room.agentRun >= this.module.chat.maxAgentRun) {
      return 'wait-for-person';
    }
    room.agentRun += 1;
    agent.noteReply();
    this.post({ kind: 'agent', seatId: agent.id, name: agent.name, text }, now);
    for (const other of this.agents) {
      if (other !== agent) {
        other.hear('overheard', agent.name, text);
      }
    }
    return undefined;
  }

  /** 房间在这个 agent 眼里的样子。这里没有任何画面，只有进度。 */
  private answerAgent(room: RoomState, agent: AgentSeat, now: number): Record<string, unknown> {
    const inbox = agent.showInbox();
    const textsOf = (kind: string) => inbox.filter((item) => item.kind === kind);
    const requests = textsOf('request').map(({ text }) => text);
    const inviter = room.persons.find((seat) => seat.id === agent.inviterSeat);
    const result = room.game === null ? null : this.module.result(room.game);
    const awayMinutes = inviter?.awaySince != null ? Math.floor((now - inviter.awaySince) / 60_000) : null;
    return {
      phase: room.phase,
      game: this.module.title,
      partner: {
        name: inviter?.name ?? null,
        present: !!inviter && inviter.awaySince === null,
        ...(awayMinutes !== null && { away_minutes: awayMinutes }),
      },
      ...(room.game !== null && {
        seconds_left: Math.ceil(timeLeft(room.clock, now) / 1_000),
        ...this.module.agentStatus(room.game),
      }),
      ...(result && { result }),
      ...(requests.length > 0 && { messages_for_you: requests }),
      ...(textsOf('overheard').length > 0 && { overheard: textsOf('overheard').map(({ from, text }) => ({ from, text })) }),
      ...(textsOf('event').length > 0 && { room_events: textsOf('event').map(({ text }) => text) }),
      replies_left: agent.replies,
      next_step: room.phase === 'over'
        ? 'The game is over. Tell the person how it went and stop.'
        : requests.length > 0
          ? 'Answer messages_for_you with say.'
          : room.phase === 'lobby'
            ? 'The person has not started the game yet. Call wait_for_message.'
            : 'If you have not read the manual of this game yet, call read_manual. Otherwise call wait_for_message.',
    };
  }

  private findAgent(secret: unknown): AgentSeat | null {
    return typeof secret === 'string' ? this.agents.find((seat) => seat.matches(secret)) ?? null : null;
  }

  private agentLimiter(id: string): SlidingWindowRateLimiter {
    let limiter = this.agentLimiters.get(id);
    if (!limiter) {
      limiter = new SlidingWindowRateLimiter({ maxRequests: AGENT.maxCallsPerMinute, windowMs: 60_000 });
      this.agentLimiters.set(id, limiter);
    }
    return limiter;
  }

  // ---- 计时、聊天和存盘 ----

  private get module(): GameModule {
    return findGame(this.room?.gameId) ?? DEFAULT_GAME;
  }

  /** 把计时算到现在。时间到了，这局就结束。 */
  private settleClock(now: number): void {
    const room = this.room;
    if (room?.phase !== 'playing') {
      return;
    }
    const runsUntil = this.module.clock.pauseWhileAgentIsSilent
      ? Math.min(...this.agents.map((agent) => agent.activeUntil()))
      : Infinity;
    room.clock = advanceClock(room.clock, now, runsUntil);
    if (isTimeUp(room.clock)) {
      room.game = this.module.timeUp(room.game);
      this.announce('时间到，这局输了。', now);
      this.finishIfOver(room);
      this.sync(now);
    }
  }

  private finishIfOver(room: RoomState): void {
    if (room.phase === 'playing' && this.module.result(room.game)) {
      room.phase = 'over';
      room.clock = stopClock(room.clock);
    }
  }

  /** 房间自己说的话。人在聊天里看到，agent 在下一次回答里收到。`except` 自己做的事不用再告诉它。 */
  private announce(text: string, now: number, except?: AgentSeat, kind: 'system' | 'note' = 'system'): void {
    this.post({ kind, seatId: null, name: '', text }, now);
    for (const agent of this.agents) {
      if (agent !== except && agent.hasJoined) {
        // 让它分得清哪句是故事，不会拿去解谜。
        agent.hear('event', '', kind === 'note' ? `值班日志（故事，不是线索）：${text}` : text);
        // 房间里有了动静，它可以说一句。
        agent.allowReplies(Math.max(agent.replies, 1));
      }
    }
    if (this.room) {
      this.room.agentRun = Math.min(this.room.agentRun, this.module.chat.maxAgentRun - 1);
    }
  }

  private announceNote(text: string | null | undefined, now: number): void {
    if (text) {
      this.announce(text, now, undefined, 'note');
    }
  }

  private isChatFull(): boolean {
    return this.messages.filter(({ kind }) => kind === 'person' || kind === 'agent').length >= CHAT.maxMessages;
  }

  private post(message: Omit<ChatMessage, 'id' | 'at'>, now: number): void {
    const full: ChatMessage = { id: this.messages.length + 1, ...message, at: now };
    this.messages.push(full);
    for (const [ws, session] of this.sessions) {
      if (session.seatId) {
        this.send(ws, { type: 'chat', message: full });
      }
    }
  }

  private keepRoom(now: number): void {
    if (this.room) {
      this.room.expiresAt = now + ROOM_TTL_MS;
    }
  }

  /** 排队执行，一次一件。开始前先算计时，结束后回答等着的 agent、存盘并重新定时。 */
  private run<T>(command: (now: number) => Promise<T>): Promise<T> {
    const result = this.queue.then(async () => {
      const now = Date.now();
      this.settleClock(now);
      const value = await command(now);
      const answers = await this.finishWaits(now);
      await this.save();
      await this.scheduleAlarm();
      // 存好了才发，免得消息算作看过了，agent 却没收到。
      answers.forEach(([ws, response]) => this.answerCall(ws, response));
      return value;
    });
    this.queue = result.catch((error: unknown) => {
      console.error(JSON.stringify({ event: 'room-command-failed', error: String(error) }));
    });
    return result;
  }

  private async save(): Promise<void> {
    const room = JSON.stringify(this.room);
    if (this.room && room !== this.saved.room) {
      this.saved.room = room;
      await this.ctx.storage.put(ROOM_KEY, this.room);
    }
    const agents = this.agents.map((seat) => seat.serialize());
    const serialized = JSON.stringify(agents);
    if (serialized !== this.saved.agents) {
      this.saved.agents = serialized;
      await this.ctx.storage.put(AGENTS_KEY, agents);
    }
    for (; this.savedMessages < this.messages.length; this.savedMessages += 1) {
      const message = this.messages[this.savedMessages];
      await this.ctx.storage.put(`${CHAT_PREFIX}${String(message.id).padStart(6, '0')}`, message);
    }
  }

  async alarm(): Promise<void> {
    this.alarmAt = null;
    await this.run(async (now) => {
      this.syncIfPresenceChanged(now);
      if (this.room && this.room.expiresAt <= now) {
        if ([...this.sessions.values()].some((session) => session.seatId)) {
          this.keepRoom(now);
        } else {
          await this.deleteRoom();
        }
      }
    });
  }

  /** 一个房间只有一个定时器，所有到点要做的事都靠它。 */
  private async scheduleAlarm(): Promise<void> {
    if (!this.room) {
      return;
    }
    const now = Date.now();
    const next = Math.min(
      this.room.expiresAt,
      this.room.clock.runningSince === null ? Infinity : now + timeLeft(this.room.clock, now),
      ...(this.room.phase === 'over' ? [] : this.agents.map((agent) => agent.nextPresenceChange(now))),
    );
    if (next !== this.alarmAt) {
      this.alarmAt = next;
      await this.ctx.storage.setAlarm(next);
    }
  }

  private async deleteRoom(): Promise<void> {
    this.room = null;
    this.agents = [];
    this.messages = [];
    this.savedMessages = 0;
    this.saved = { room: 'null', agents: '[]' };
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  // ---- 发给浏览器 ----

  private presenceKey(now: number): string {
    return this.agents.map((agent): AgentPresence => agent.presence(now)).join();
  }

  private syncIfPresenceChanged(now: number): void {
    if (this.presenceKey(now) !== this.room?.shownPresence) {
      this.sync(now);
    }
  }

  private sync(now: number): void {
    const { room } = this;
    if (!room) {
      return;
    }
    room.shownPresence = this.presenceKey(now);
    for (const [ws, session] of this.sessions) {
      const person = room.persons.find((seat) => seat.id === session.seatId);
      if (person) {
        this.send(ws, { type: 'room', room: this.viewFor(room, person, now) });
      }
    }
  }

  private viewFor(room: RoomState, person: PersonSeat, now: number): RoomView {
    return {
      roomId: room.roomId,
      phase: room.phase,
      game: { id: this.module.id, title: this.module.title },
      yourSeat: person.id,
      seats: [
        ...room.persons.map(({ id, role, name, awaySince }) =>
          ({ id, role, kind: 'person' as const, name, isPresent: awaySince === null })),
        ...this.agents.map((agent) => {
          const presence = agent.presence(now);
          return {
            id: agent.id,
            role: agent.role,
            kind: 'agent' as const,
            name: agent.name,
            isPresent: presence !== 'absent',
            agent: { presence, hasJoined: agent.hasJoined },
          };
        }),
      ],
      clock: { limitMs: room.clock.limitMs, leftMs: timeLeft(room.clock, now), isRunning: room.clock.runningSince !== null },
      canStart: this.canStart(room, now),
      view: room.game === null ? null : this.module.viewFor(room.game, person.role),
      result: room.game === null ? null : this.module.result(room.game),
    };
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // 连接已经断了，关闭事件会来收拾。
    }
  }

  private limitersOf(ws: WebSocket): Limiters {
    let limiters = this.limiters.get(ws);
    if (!limiters) {
      limiters = {
        frames: new SlidingWindowRateLimiter({ maxRequests: MAX_FRAMES_PER_TEN_SECONDS, windowMs: 10_000 }),
        chat: new SlidingWindowRateLimiter({ maxRequests: CHAT.maxPerTenSeconds, windowMs: 10_000 }),
      };
      this.limiters.set(ws, limiters);
    }
    return limiters;
  }

  private forgetSocket(ws: WebSocket): void {
    this.sessions.delete(ws);
    this.limiters.delete(ws);
  }

  private dropSocket(ws: WebSocket, code: number, reason: string): void {
    this.forgetSocket(ws);
    try {
      ws.close(code, reason);
    } catch {
      // 已经关了。
    }
  }
}
