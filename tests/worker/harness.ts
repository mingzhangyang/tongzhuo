import { vi } from 'vitest';
import type { ChatMessage, RoomView, ServerMessage } from '../../shared/protocol';
import { parseAgentCode } from '../../shared/agentCode';
import type { FoghornState } from '../../worker/src/games/foghorn';
import type { AgentOp, AgentRoomRequest } from '../../worker/src/mcp';
import { RoomDurableObject } from '../../worker/src/RoomDurableObject';

export const ROOM_ID = 'ROOM123456';

(globalThis as Record<string, unknown>).WebSocketRequestResponsePair ??= class {
  constructor(readonly request: string, readonly response: string) {}
};

/** 房间这一头的连接，记下发给浏览器的每一条消息。 */
class FakeSocket {
  readonly sent: string[] = [];
  closed: { code: number; reason: string } | null = null;
  private attachment: unknown = null;

  send(data: string): void { this.sent.push(data); }
  close(code: number, reason: string): void { this.closed = { code, reason }; }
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

  static async open(): Promise<TestRoom> {
    const test = new TestRoom();
    await test.restart();
    return test;
  }

  /** 像部署后那样重新启动。`keepSockets` 是休眠后醒来，连接还在。 */
  async restart(keepSockets = false): Promise<void> {
    if (!keepSockets) {
      this.sockets = [];
    }
    let ready: Promise<unknown> = Promise.resolve();
    const ctx = {
      storage: this.storage,
      acceptWebSocket: (ws: FakeSocket) => this.sockets.push(ws),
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

  agent(code: string, op: AgentOp, rest: Partial<AgentRoomRequest> = {}) {
    return this.room.handleAgentRequest({ op, secret: parseAgentCode(code)!.secret, ...rest });
  }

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
