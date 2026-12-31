export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace;
  AGENT_CALL_LIMIT: RateLimit;
  ROOM_OPEN_LIMIT: RateLimit;
}
