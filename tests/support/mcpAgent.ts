import { ScriptedGuide } from './guide';

type State = Record<string, unknown> & { phase?: string; messages_for_you?: string[]; manual?: string };

/** 像真的 agent 那样，只通过 /mcp 玩。 */
export class McpAgent {
  private id = 0;
  private guide: ScriptedGuide | null = null;

  constructor(private readonly origin: string, private readonly code: string) {}

  async call(name: string, args: Record<string, unknown> = {}): Promise<State> {
    const response = await fetch(`${this.origin}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({
        jsonrpc: '2.0', id: ++this.id, method: 'tools/call', params: { name, arguments: { code: this.code, ...args } },
      }),
    });
    const { result } = await response.json() as { result: { isError?: boolean; content: { text: string }[]; structuredContent: State } };
    if (result.isError) {
      throw new Error(`${name}：${result.content[0].text}`);
    }
    return result.structuredContent;
  }

  /** 坐下，等开始，读说明书，有问必答，直到这局结束。返回最后的状态。 */
  async play(name = '小C'): Promise<State> {
    let state = await this.call('join_room', { name });
    while (state.phase !== 'over') {
      if (state.phase === 'playing' && !this.guide) {
        state = await this.call('read_manual');
        this.guide = new ScriptedGuide(state.manual!);
        state = await this.call('say', { text: '我拿到说明书了。你看到了什么？' });
      } else if (state.messages_for_you && this.guide) {
        state = await this.call('say', { text: this.guide.answer(state.messages_for_you.at(-1)!) });
      } else {
        state = await this.call('wait_for_message');
      }
    }
    return state;
  }
}
