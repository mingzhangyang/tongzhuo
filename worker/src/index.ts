import { isValidRoomId } from '../../shared/roomId';
import type { Env } from './env';
import { MCP_PATH, handleMcpRequest, type AgentRoomResponse } from './mcp';
import { AGENT_REQUEST_PATH, RoomDurableObject } from './RoomDurableObject';
import { isSameOrigin, withSecurityHeaders } from './security';

function refuse(error: string, status: number): Response {
  return Response.json({ error }, { status });
}

/** `/ws/ABC` 里的 ABC。不像房间号就返回 null。 */
function roomIdFrom(pathname: string, prefix: string): string | null {
  const id = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : '';
  return isValidRoomId(id) ? id.toUpperCase() : null;
}

function callerKey(request: Request): string {
  return request.headers.get('CF-Connecting-IP') ?? 'unknown';
}

async function openRoomSocket(request: Request, env: Env, url: URL): Promise<Response> {
  const roomId = roomIdFrom(url.pathname, '/ws/');
  if (!roomId) {
    return refuse('invalid-room', 400);
  }
  if (!isSameOrigin(request)) {
    return refuse('origin-not-allowed', 403);
  }
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
    return refuse('expected-websocket', 426);
  }
  if (!(await env.ROOM_OPEN_LIMIT.limit({ key: callerKey(request) })).success) {
    return refuse('rate-limited', 429);
  }
  return env.ROOMS.get(env.ROOMS.idFromName(roomId)).fetch(new Request(`https://room/ws/${roomId}`, request));
}

async function answer(request: Request, env: Env, url: URL): Promise<Response> {
  if (url.pathname === '/api/health') {
    return Response.json({ status: 'ok' });
  }
  if (url.pathname === MCP_PATH) {
    if (!isSameOrigin(request)) {
      return refuse('origin-not-allowed', 403);
    }
    return handleMcpRequest(request, async (roomId, agentRequest) => {
      // 房间号可以乱编，每编一个就会启动一个房间，所以先按地址限速。
      if (!(await env.AGENT_CALL_LIMIT.limit({ key: callerKey(request) })).success) {
        return { error: 'rate-limited' };
      }
      const response = await env.ROOMS.get(env.ROOMS.idFromName(roomId)).fetch(`https://room${AGENT_REQUEST_PATH}`, {
        method: 'POST',
        body: JSON.stringify(agentRequest),
      });
      return response.json<AgentRoomResponse>();
    });
  }
  if (roomIdFrom(url.pathname, '/r/')) {
    // 房间页和首页是同一个文件。
    return env.ASSETS.fetch(new Request(new URL('/', url), request));
  }
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/ws/')) {
      const response = await openRoomSocket(request, env, url);
      return response.status === 101 ? response : withSecurityHeaders(response, url);
    }
    return withSecurityHeaders(await answer(request, env, url), url);
  },
} satisfies ExportedHandler<Env>;

export { RoomDurableObject };
