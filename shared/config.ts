const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;

/** 一局的规矩。想改节奏，只改这里。 */
export const ROUND = {
  /** 一局的总时限。 */
  limitMs: 15 * MINUTE,
  /** 按错这么多次就输。 */
  maxStrikes: 3,
  /** 这么快出来，多得一颗星。 */
  swiftMs: 6 * MINUTE,
  /** agent 没动静时停表，免得输得冤。 */
  pauseWhileAgentIsSilent: true,
} as const;

/** 怎么判断 agent 还在不在。agent 没有常连接，靠它的调用判断。 */
export const AGENT = {
  /** 这么久没有调用就算没动静，开始停表。比一次正常的思考长一些。 */
  silentAfterMs: 45 * SECOND,
  /** 这么久没有调用，页面提示它可能停了。 */
  quietAfterMs: 2 * MINUTE,
  /** 这么久没有调用，算它离开了。 */
  awayAfterMs: 15 * MINUTE,
  /** 「等消息」一次最多等多久。 */
  waitMs: 25 * SECOND,
  /** 还没回答的消息最多存几条，旧的先丢。 */
  maxPendingMessages: 10,
  maxCallsPerMinute: 60,
} as const;

export const CHAT = {
  maxLength: 1_000,
  /** 一局里聊天的总条数，防止聊个没完。 */
  maxMessages: 300,
  /** 每个人每 10 秒最多几条。 */
  maxPerTenSeconds: 10,
} as const;

/** 没人进出的房间保留多久。 */
export const ROOM_TTL_MS = 7 * DAY;
