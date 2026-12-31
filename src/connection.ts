import {
  CLOSE_CODES,
  HEARTBEAT_REQUEST,
  HEARTBEAT_RESPONSE,
  type ClientMessage,
  type ServerMessage,
} from '../shared/protocol';
import { personToken, savedName } from './identity';

/** offline 会自己重连；replaced 和 full 不会。 */
export type LinkStatus = 'connecting' | 'online' | 'offline' | 'replaced' | 'full';

const HEARTBEAT_MS = 20_000;
const ANSWER_MS = 5_000;
const MAX_RETRY_MS = 8_000;

/** 和房间的连接。断了自己重连，凭匿名身份坐回原位。 */
export class Connection {
  private socket: WebSocket | null = null;
  private retries = 0;
  private retryTimer = 0;
  private answerTimer = 0;
  private status: LinkStatus = 'connecting';

  constructor(
    private readonly roomId: string,
    private readonly onMessage: (message: ServerMessage) => void,
    private readonly onStatus: (status: LinkStatus) => void,
  ) {
    window.setInterval(() => this.checkAlive(), HEARTBEAT_MS);
    // 手机切去 Claude 再切回来时，连接多半已经断了。
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.checkAlive();
      }
    });
    window.addEventListener('online', () => this.checkAlive());
    this.open();
  }

  /** 发出去了就返回 true。 */
  send(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.socket.send(JSON.stringify(message));
    this.expectAnswer();
    return true;
  }

  open(): void {
    clearTimeout(this.retryTimer);
    this.stopExpecting();
    this.socket?.close();
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${protocol}//${location.host}/ws/${this.roomId}`);
    this.socket = socket;
    socket.addEventListener('open', () => {
      this.send({ type: 'join', name: savedName(), token: personToken() });
    });
    socket.addEventListener('message', ({ data }) => {
      if (this.socket !== socket) {
        return;
      }
      this.stopExpecting();
      if (data === HEARTBEAT_RESPONSE) {
        return;
      }
      const message = JSON.parse(data as string) as ServerMessage;
      if (message.type === 'room') {
        this.retries = 0;
        this.setStatus('online');
      }
      this.onMessage(message);
    });
    socket.addEventListener('close', ({ code }) => {
      if (this.socket !== socket) {
        return;
      }
      this.socket = null;
      this.stopExpecting();
      if (code === CLOSE_CODES.replaced) {
        this.setStatus('replaced');
      } else if (code === CLOSE_CODES.roomFull) {
        this.setStatus('full');
      } else {
        this.setStatus('offline');
        this.retryTimer = window.setTimeout(() => this.open(), Math.min(MAX_RETRY_MS, 500 * 2 ** this.retries));
        this.retries += 1;
      }
    });
  }

  private checkAlive(): void {
    if (this.status === 'replaced' || this.status === 'full') {
      return;
    }
    if (!this.socket) {
      this.open();
    } else if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(HEARTBEAT_REQUEST);
      this.expectAnswer();
    }
  }

  /** 房间对每条消息都有回应。等不到，就是连接早断了，只是浏览器还没发现。 */
  private expectAnswer(): void {
    this.answerTimer ||= window.setTimeout(() => {
      this.setStatus('offline');
      this.open();
    }, ANSWER_MS);
  }

  private stopExpecting(): void {
    clearTimeout(this.answerTimer);
    this.answerTimer = 0;
  }

  private setStatus(status: LinkStatus): void {
    if (this.status !== status) {
      this.status = status;
      this.onStatus(status);
    }
  }
}
