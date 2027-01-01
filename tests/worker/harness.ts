import { vi } from 'vitest';
import type { ChatMessage, RoomView, ServerMessage } from '../../shared/protocol';
import { parseAgentCode } from '../../shared/agentCode';
import type { FoghornState } from '../../worker/src/games/foghorn';
import type { AgentOp, AgentRoomRequest } from '../../worker/src/mcp';
import { AGENT_WAIT_PATH, callRoom } from '../../worker/src/agentCall';
import { RoomDurableObject } from '../../worker/src/RoomDurableObject';

export const ROOM_ID = 'ROOM123456';

(globalThis as Record<string, unknown>).WebSocketRequestResponsePair ??= class {
  constructor(readonly request: string, readonly response: string) {}
};

/** 房间这一头的连接，记下发出去的每一条消息。 */
class FakeSocket {
  readonly sent: string[] = [];
  closed: { code: number; reason: string } | null = null;
  private attachment: unknown = null;

  /** `onSend`、`onClose` 是连接的另一头。浏览器那头不用，直接看 `sent`。 */
  constructor(private readonly onSend?: (data: string) => void, private readonly onClose?: () => void) {}

  send(data: string): void { this.sent.push(data); this.onSend?.(data); }
  close(code: number, reason: string): void { this.closed = { code, reason }; this.onClose?.(); }
  serializeAttachment(value: unknown): void { this.attachment = structuredClone(value); }
  deserializeAttachment(): unknown { return this.attachment; }
}

class FakeStorage {
  readonly values = new Map<string, unknown>();
  alarmAt: number | null = null;

  async get(key: string) { return structuredClone(this.values.get(key)); }
  async put(key: string, value: unknown) { this.values.set(key, structuredClone(value)); }
  async list({ prefix }: { prefix: string }) {
    return new Map([...this.values].filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  async deleteAll() { this.values.clear(); }
  async setAlarm(at: number) { this.alarmAt = at; }
  async deleteAlarm() { this.alarmAt = null; }
}

export class Browser {
  constructor(private readonly test: TestRoom, readonly socket: FakeSocket) {}

  async send(message: Record<string, unknown> | string): Promise<void> {
    const frame = typeof message === 'string' ? message : JSON.stringify(message);
    this.test.room.webSocketMessage(this.socket as unknown as WebSocket, frame);
    await settle();
  }

  get received(): ServerMessage[] {
    return this.socket.sent.map((data) => JSON.parse(data) as ServerMessage);
  }

  get view(): RoomView {
    const last = this.received.findLast((message) => message.type === 'room');
    if (last?.type !== 'room') {
      throw new Error('还没收到房间状态');
    }
    return last.room;
  }

  get chat(): ChatMessage[] {
    return this.received.flatMap((message) =>
      message.type === 'history' ? message.messages : message.type === 'chat' ? [message.message] : []);
  }

  get errors(): string[] {
    return this.received.flatMap((message) => (message.type === 'error' ? [message.code] : []));
  }

  get code(): string {
    const last = this.received.findLast((message) => message.type === 'invite');
    return last?.type === 'invite' ? last.code : '';
  }
}

export class TestRoom {
  room!: RoomDurableObject;
  readonly storage = new FakeStorage();
  sockets: FakeSocket[] = [];
  /** 每条连接的标签。agent 的连接靠它认出来。 */
  private readonly tags = new Map<FakeSocket, string[]>();
  /** agent 开过的每一次要等的调用。`hangUp` 是从 agent 那头断开。 */
  readonly agentCalls: { socket: FakeSocket; hangUp: () => Promise<void> }[] = [];

  static async open(): Promise<TestRoom> {
    const test = new TestRoom();
    await test.restart();
    return test;
  }

  /** 像部署后那样重新启动。`keepSockets` 是休眠后醒来，连接还在。 */
  async restart(keepSockets = false): Promise<void> {
    if (!keepSockets) {
      // agent 那头会发现连接断了；浏览器会自己重连。
      this.sockets.splice(0).forEach((socket) => this.tags.has(socket) && socket.close(1006, ''));
    }
    let ready: Promise<unknown> = Promise.resolve();
    const ctx = {
      storage: this.storage,
      acceptWebSocket: (ws: FakeSocket, tags?: string[]) => {
        this.sockets.push(ws);
        if (tags) {
          this.tags.set(ws, tags);
        }
      },
      getTags: (ws: FakeSocket) => this.tags.get(ws) ?? [],
      getWebSockets: () => this.sockets,
      setWebSocketAutoResponse: () => undefined,
      blockConcurrencyWhile: (work: () => Promise<unknown>) => (ready = work()),
    };
    this.room = new RoomDurableObject(ctx as never, {} as never);
    await ready;
  }

  connect(): Browser {
    const socket = new FakeSocket();
    this.room.openSession(socket as unknown as WebSocket, ROOM_ID);
    return new Browser(this, socket);
  }

  async join(name = '小明', token = `token-of-${[...name].map((char) => char.codePointAt(0)).join('-')}-0123456789`): Promise<Browser> {
    const browser = this.connect();
    await browser.send({ type: 'join', name, token });
    return browser;
  }

  async disconnect(browser: Browser): Promise<void> {
    this.sockets = this.sockets.filter((socket) => socket !== browser.socket);
    this.room.webSocketClose(browser.socket as unknown as WebSocket);
    await settle();
  }

  /** 和真的一样，由外层 Worker 的 `callRoom` 转给房间，等也在那里等。 */
  agent(code: string, op: AgentOp, rest: Partial<AgentRoomRequest> = {}) {
    return callRoom({ fetch: this.fetchRoom } as never, { op, secret: parseAgentCode(code)!.secret, ...rest });
  }

  private readonly fetchRoom = async (url: string, init: { body?: string }) => {
    if (new URL(url).pathname !== AGENT_WAIT_PATH) {
      const response = await this.room.handleAgentRequest(JSON.parse(init.body!));
      return { json: async () => structuredClone(response) };
    }
    const emit = new EventTarget();
    const server = new FakeSocket(
      (data) => emit.dispatchEvent(new MessageEvent('message', { data })),
      () => emit.dispatchEvent(new Event('close')),
    );
    this.room.openAgentCall(server as unknown as WebSocket);
    const hangUp = async () => {
      this.sockets = this.sockets.filter((socket) => socket !== server);
      this.room.webSocketClose(server as unknown as WebSocket);
      await settle();
    };
    this.agentCalls.push({ socket: server, hangUp });
    return {
      webSocket: {
        accept: () => undefined,
        addEventListener: emit.addEventListener.bind(emit),
        send: (data: string) => this.room.webSocketMessage(server as unknown as WebSocket, data),
        close: () => undefined,
      },
    };
  };

  /** 说一句，不等回答。 */
  say(code: string, text: string) {
    return this.agent(code, 'say', { text, wait: false });
  }

  /** 时间往前走，中途该响的定时器都响。 */
  async advance(ms: number): Promise<void> {
    const target = Date.now() + ms;
    for (;;) {
      const at = this.storage.alarmAt;
      if (at === null || at > target) {
        break;
      }
      await vi.advanceTimersByTimeAsync(Math.max(0, at - Date.now()));
      if (this.storage.alarmAt === at) {
        this.storage.alarmAt = null;
        await this.room.alarm();
      }
    }
    await vi.advanceTimersByTimeAsync(target - Date.now());
    await settle();
  }

  /** 服务器存着的整局，里面有答案。只有测试能看。 */
  get secretGame(): FoghornState {
    return (this.storage.values.get('room') as { game: FoghornState }).game;
  }

  /** 人和 agent 都坐下，并且开始了。 */
  async start(): Promise<{ browser: Browser; code: string }> {
    const browser = await this.join();
    await browser.send({ type: 'invite-agent' });
    const { code } = browser;
    await this.agent(code, 'join', { name: '小C' });
    await browser.send({ type: 'start' });
    return { browser, code };
  }
}

/** 让排着队的承诺都跑完。 */
export async function settle(): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    await Promise.resolve();
  }
}
