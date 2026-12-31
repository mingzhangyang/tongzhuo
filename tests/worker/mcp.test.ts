import { describe, expect, it } from 'vitest';
import { handleMcpRequest, type AgentRoomRequest, type AgentRoomResponse } from '../../worker/src/mcp';

const CODE = `ROOM123456.${'a'.repeat(32)}`;

async function rpc(body: unknown, answer: AgentRoomResponse | Error = { state: { phase: 'lobby' } }) {
  const calls: { roomId: string; request: AgentRoomRequest }[] = [];
  const response = await handleMcpRequest(
    new Request('https://example.test/mcp', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }),
    async (roomId, request) => {
      calls.push({ roomId, request });
      if (answer instanceof Error) {
        throw answer;
      }
      return answer;
    },
  );
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, calls };
}

const call = (name: string, args: Record<string, unknown> = {}) =>
  ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { code: CODE, ...args } } });

describe('/mcp', () => {
  it('握手时报出版本和玩法说明', async () => {
    const { body } = await rpc({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    expect(body.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'tongzhuo' } });
    expect(body.result.instructions).toContain('https://example.test/agents/');
  });

  it('列出六个工具，每个都要邀请码', async () => {
    const { body } = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const tools = body.result.tools as { name: string; inputSchema: { required: string[] } }[];
    expect(tools.map(({ name }) => name)).toEqual([
      'join_room', 'read_manual', 'get_status', 'wait_for_message', 'say', 'leave_room',
    ]);
    tools.forEach(({ inputSchema }) => expect(inputSchema.required).toContain('code'));
  });

  it('把调用转给邀请码里的房间', async () => {
    expect((await rpc(call('join_room', { name: '小C' }))).calls)
      .toEqual([{ roomId: 'ROOM123456', request: { op: 'join', secret: 'a'.repeat(32), name: '小C' } }]);
    expect((await rpc(call('say', { text: '你好' }))).calls[0].request).toMatchObject({ op: 'say', text: '你好', wait: true });
    expect((await rpc(call('say', { text: '你好', wait: false }))).calls[0].request).toMatchObject({ wait: false });
  });

  it('说明书原样给出', async () => {
    const { body } = await rpc(call('read_manual'), { manual: '第一条', state: { phase: 'playing' } });
    expect(body.result.content[0].text).toMatch(/^第一条\n/);
    expect(body.result.structuredContent).toEqual({ manual: '第一条', phase: 'playing' });
  });

  it('出错时说清楚该怎么办', async () => {
    const wrongCode = await rpc({ ...call('get_status'), params: { name: 'get_status', arguments: { code: 'nope' } } });
    expect(wrongCode.calls).toEqual([]);
    expect(wrongCode.body.result.isError).toBe(true);
    const failed = await rpc(call('get_status'), new Error('deploy'));
    expect(failed.body.result.content[0].text).toContain('get_status');
    expect((await rpc(call('open_door'))).body.error.code).toBe(-32602);
  });

  it('不合规的请求都有回答', async () => {
    expect((await rpc('{')).status).toBe(400);
    expect((await rpc([])).status).toBe(400);
    expect((await rpc('x'.repeat(20_000))).status).toBe(413);
    expect((await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
    expect((await rpc({ jsonrpc: '2.0', id: 1, method: 'nope' })).body.error.code).toBe(-32601);
    const get = await handleMcpRequest(new Request('https://example.test/mcp'), async () => ({}));
    expect(get.status).toBe(405);
  });
});
