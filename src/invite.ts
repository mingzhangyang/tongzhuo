/** 发给自己 agent 的那段话。 */
export function inviteMessage(code: string): string {
  return `和我一起玩「同桌」的解谜房间。连接 MCP 服务器 ${mcpAddress()}，用邀请码 ${code} 调用 join_room，然后用 wait_for_message 等我开始。`
    + '开始后读一遍 read_manual，用 say 问我看到了什么，再告诉我怎么做。请一直玩到这局结束，中途不要停下来。'
    + `规则见 ${location.origin}/agents/`;
}

export function mcpAddress(): string {
  return `${location.origin}/mcp`;
}
