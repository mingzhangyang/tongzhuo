import { AGENT } from '../../shared/config';
import type { AgentRoomRequest, AgentRoomResponse } from './mcp';

/** 不用等的调用，POST 到这个路径。外面的请求到不了这里。 */
export const AGENT_REQUEST_PATH = '/agent';
/** 要等消息的调用，连到这个路径：先发调用的内容，收到的第一条就是回答。 */
export const AGENT_WAIT_PATH = '/agent/wait';
/** 在这条连接上发这个，房间就不再等，马上回答。 */
export const WAIT_IS_OVER = 'wait-is-over';
/** 到点后这么久还没有回答，就当房间出了问题。 */
const ANSWER_GRACE_MS = 10_000;

/**
 * 把 agent 的一次调用交给房间。
 * 等消息的时间耗在这里，不在房间里：Worker 等着不收费；房间只要手上有没答完的请求，就不能休眠，一直计费。
 */
export async function callRoom(room: Pick<Fetcher, 'fetch'>, request: AgentRoomRequest): Promise<AgentRoomResponse> {
  const isWaiting = request.op === 'wait' || (request.op === 'say' && request.wait !== false);
  if (!isWaiting) {
    const response = await room.fetch(`https://room${AGENT_REQUEST_PATH}`, { method: 'POST', body: JSON.stringify(request) });
    return response.json<AgentRoomResponse>();
  }
  const { webSocket } = await room.fetch(`https://room${AGENT_WAIT_PATH}`, { headers: { Upgrade: 'websocket' } });
  if (!webSocket) {
    throw new Error('the room did not open a connection');
  }
  return waitForAnswer(webSocket, request);
}

function waitForAnswer(ws: WebSocket, request: AgentRoomRequest): Promise<AgentRoomResponse> {
  let timer: ReturnType<typeof setTimeout>;
  const answer = new Promise<AgentRoomResponse>((resolve, reject) => {
    ws.addEventListener('message', ({ data }) => resolve(JSON.parse(data as string) as AgentRoomResponse));
    // 比如正好在部署，所有房间都在重启。已经有回答的话，这里不起作用。
    ws.addEventListener('close', () => reject(new Error('the room closed the connection')));
    ws.addEventListener('error', () => reject(new Error('the connection to the room broke')));
    ws.accept();
    ws.send(JSON.stringify(request));
    timer = setTimeout(() => {
      timer = setTimeout(() => reject(new Error('the room did not answer')), ANSWER_GRACE_MS);
      ws.send(WAIT_IS_OVER);
    }, AGENT.waitMs);
  });
  return answer.finally(() => {
    clearTimeout(timer);
    ws.close(1000);
  });
}
