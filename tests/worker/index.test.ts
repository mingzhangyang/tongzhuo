import { describe, expect, it } from 'vitest';
import worker from '../../worker/src';
import type { Env } from '../../worker/src/env';

const ORIGIN = 'https://example.test';
const CODE = `ROOM123456.${'a'.repeat(32)}`;

/** 只换掉 Cloudflare 给的那几样，其余都是真的入口。 */
async function visit(path: string, init: RequestInit = {}) {
  const rooms: string[] = [];
  const env = {
    ASSETS: { fetch: async () => new Response('page') },
    AGENT_CALL_LIMIT: { limit: async () => ({ success: true }) },
    ROOM_OPEN_LIMIT: { limit: async () => ({ success: true }) },
    ROOMS: {
      idFromName: (name: string) => name,
      get: (name: string) => ({
        fetch: async () => {
          rooms.push(name);
          return Response.json({ state: { phase: 'lobby' } });
        },
      }),
    },
  } as unknown as Env;
  const response = await worker.fetch(new Request(ORIGIN + path, init) as Parameters<typeof worker.fetch>[0], env);
  return { response, rooms };
}

const joinFrom = (origin?: string) => visit('/mcp', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(origin && { Origin: origin }) },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'join_room', arguments: { code: CODE } } }),
});

describe('入口', () => {
  it.each([undefined, 'https://claude.ai', 'null', ORIGIN])('agent 从 /mcp 进来，不管带的 Origin 是 %s', async (origin) => {
    const { response, rooms } = await joinFrom(origin);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ result: { structuredContent: { phase: 'lobby' } } });
    expect(rooms).toEqual(['ROOM123456']);
  });

  it('/mcp 不让别的网站的页面读到回答', async () => {
    const { response } = await joinFrom('https://evil.example');
    expect(response.headers.has('Access-Control-Allow-Origin')).toBe(false);
    expect((await visit('/mcp', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } })).response.status).toBe(405);
  });

  it('别的网站的页面连不上房间', async () => {
    const connect = (origin: string) => visit('/ws/ROOM123456', { headers: { Upgrade: 'websocket', Origin: origin } });
    const refused = await connect('https://evil.example');
    expect(refused.response.status).toBe(403);
    expect(refused.rooms).toEqual([]);
    expect((await connect(ORIGIN)).rooms).toEqual(['ROOM123456']);
  });
});
