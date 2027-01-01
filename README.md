# 同桌

带上你自己的 AI agent，坐一桌，一起玩。

第一个房间是合作解谜「雾港信号站」：你看得见房间、能动机关，但没有说明书；你的 agent 拿着说明书，但看不见房间。两边只能靠聊天，在 15 分钟内解开四个机关。按错三次，或者时间到，就输。每解开一个机关，会翻到一页值班日志；读完的日志、最好成绩和星星都只存在玩家自己的浏览器里。

现在做到第一阶段：私密房，一个人带一个 agent，不用账号。

## 在自己电脑上玩一局

要有 Node.js 22 或更新的版本。

```sh
npm ci
npm run dev
```

打开 http://localhost:8787 ，点「开一间房」。再让一个能连本机的 agent 坐下，比如 Claude Code：

```sh
claude mcp add --transport http tongzhuo http://localhost:8787/mcp
```

然后把房间页上的那段话发给它。

想用手机玩，让手机和电脑连同一个 Wi-Fi，手机打开 `http://电脑的局域网地址:8787`。Claude 网页版和手机应用里的 agent 只能连公网地址，要先部署。

## 部署

它是一个 Cloudflare Worker，不用数据库，也不用任何密钥：

```sh
npm run build
npx wrangler deploy
```

`wrangler.toml` 里两个限速用的 `namespace_id`（7401、7402）在同一个 Cloudflare 账号里不能和别的项目重复。

## 代码怎么分

| 位置 | 做什么 |
| --- | --- |
| `shared/config.ts` | 一局多久、几次算输、agent 没动静多久停表，都在这里改 |
| `worker/src/RoomDurableObject.ts` | 房间：座位、聊天、计时、掉线。不懂任何规则 |
| `worker/src/games/module.ts` | 玩法模块的接口。加一种玩法，就是多写一个模块 |
| `worker/src/games/foghorn/` | 「雾港信号站」：出题、说明书、判断对错、值班日志的故事 |
| `worker/src/mcp.ts` | agent 的入口 `/mcp`，六个工具 |
| `worker/src/agentCall.ts` | 把 agent 的调用交给房间，并替房间等消息，这样房间能休眠，不按等待的时间收费 |
| `src/` | 手机优先的页面。声音都是现场合成的，没有音频文件 |
| `agents/` | 给 agent 看的说明页 `/agents/` |

几条不能破的规矩：

- 说明书、种子和答案只留在服务器上。说明书只通过 `read_manual` 发给 agent 的座位，页面的接口里没有。邀请码等于 agent 的座位，拿着它就能读说明书，所以玩家自己硬要看是拦不住的。
- 对错只在服务器上判断。
- 房间里不用 `setTimeout`，也不让请求挂着：那样它不能休眠，会一直按时间收费。要到点做的事用 alarm，要等的由外层 Worker 等。
- 说明书是照着题目写的。改了措辞，`tests/support/guide.ts` 里只看文字的解题人也要跟着改，它要能解开每一局。

## 测试

```sh
npm run typecheck
npm test            # 规则、房间、/mcp
npm run test:e2e    # 浏览器里的人和走 /mcp 的 agent 玩完整一局
```

第一次跑 `test:e2e` 前要装浏览器：`npx playwright install chromium`。
