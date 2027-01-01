import { expect, test, type Page } from '@playwright/test';
import { createRoomId } from '../shared/roomId';
import { solveLevers } from '../tests/support/guide';
import { McpAgent } from '../tests/support/mcpAgent';

/** 玩家开一间房，把页面上那段话里的邀请码交给 agent。 */
async function openRoom(page: Page, origin: string): Promise<McpAgent> {
  await page.goto('/');
  await page.getByLabel('你的昵称').fill('小明');
  await page.getByRole('button', { name: '开一间房' }).click();
  const invite = page.getByText('用邀请码');
  await expect(invite).toBeVisible();
  const code = (await invite.textContent())!.match(/[A-Z0-9]{10}\.[A-Za-z0-9]{32}/)![0];
  return new McpAgent(origin, code);
}

async function start(page: Page): Promise<void> {
  await expect(page.getByText('小C 坐下了')).toBeVisible();
  await page.getByRole('button', { name: '开始', exact: true }).click();
  await expect(page.getByText('你看到了什么？').last()).toBeVisible();
}

/** 说一句，等 agent 回答。 */
async function ask(page: Page, text: string): Promise<string> {
  const answers = page.locator('.message.is-agent .message-text');
  const count = await answers.count();
  await page.getByLabel('给 agent 的话').fill(text);
  await page.getByRole('button', { name: '发送' }).click();
  await expect(answers).toHaveCount(count + 1);
  return (await answers.last().textContent())!;
}

/** 问 agent 该拉哪两根，照着拉。返回它的回答。 */
async function solveLeverStage(page: Page): Promise<string> {
  const colors = await page.locator('.lever-name').allTextContents();
  const plaque = await page.locator('.plaque').textContent();
  const pulls = await ask(page, `拉杆从左到右是${colors.join('、')}，铭牌是 ${plaque}`);
  await pull(page, [...pulls.matchAll(/([红蓝黄白绿黑])色/g)].map(([, color]) => color));
  return pulls;
}

async function pull(page: Page, colors: string[]): Promise<void> {
  for (const color of colors) {
    await page.getByRole('button', { name: `${color}色拉杆`, exact: true }).click();
    await page.getByRole('button', { name: `拉下${color}色拉杆` }).click();
    // 第一根拉下后还在拉杆台，第二根拉下就换到信号灯。
    await expect(page.locator('.lever.is-pulled').filter({ hasText: color }).or(page.locator('.lamp-art'))).toBeVisible();
  }
}

async function solveLampStage(page: Page, rhythm: string): Promise<void> {
  const frequency = (await ask(page, `灯在闪：${rhythm}`)).match(/\d\.\d\d/)![0];
  await page.getByLabel('频率旋钮').fill(String(Math.round(Number(frequency) * 100)));
  await expect(page.locator('output')).toHaveText(frequency);
  await page.getByRole('button', { name: '就停在这个频率' }).click();
}

async function solveChartStage(page: Page): Promise<void> {
  const seals = page.locator('.seal');
  await expect(seals).toHaveCount(4);
  const names = await seals.evaluateAll((all) => all.map((seal) => seal.getAttribute('aria-label')!.replace('铜章：', '')));
  const order = (await ask(page, `四枚铜章是：${names.join('、')}`)).replace('依次按：', '').split('、');
  expect(order).toHaveLength(4);
  for (const [index, name] of order.entries()) {
    await page.getByRole('button', { name: `铜章：${name}`, exact: true }).click();
    await page.getByRole('button', { name: '按下这枚铜章' }).click();
    // 第四枚按下就换到保险柜。
    await expect(page.locator('.seal.is-pressed')).toHaveCount(index < 3 ? index + 1 : 0);
  }
}

async function solveSafeStage(page: Page): Promise<void> {
  const emblem = (await page.locator('.emblem').getAttribute('aria-label'))!.split('：')[1];
  const code = (await ask(page, `柜门上的徽记是${emblem}`)).match(/\d{4}/)![0];
  for (const digit of code) {
    await page.getByRole('button', { name: digit, exact: true }).click();
  }
  await page.getByRole('button', { name: '转动把手' }).click();
}

/** 直接照说明书拉完两根，停在信号灯这一关。 */
async function openAtLamp(page: Page, origin: string): Promise<McpAgent> {
  const agent = await openRoom(page, origin);
  await agent.call('join_room', { name: '小C' });
  await page.getByRole('button', { name: '开始', exact: true }).click();
  await expect(page.locator('.lever')).toHaveCount(4);
  const { manual } = await agent.call('read_manual');
  const colors = await page.locator('.lever-name').allTextContents();
  await pull(page, solveLevers(manual!, colors, Number(await page.locator('.plaque').textContent())));
  await expect(page.locator('.lamp-art')).toBeVisible();
  return agent;
}

/** 灯要整个看得见：不在屏幕外，也没被自己的画框裁掉。 */
async function expectWholeLamp(page: Page): Promise<void> {
  const glass = page.locator('.lamp-glass');
  await expect(glass).toBeInViewport({ ratio: 1 });
  expect(await glass.evaluate((element) => {
    const inner = element.getBoundingClientRect();
    const frame = element.closest('svg')!.getBoundingClientRect();
    return inner.top >= frame.top && inner.bottom <= frame.bottom && inner.left >= frame.left && inner.right <= frame.right;
  })).toBe(true);
}

/** 看灯，不看代码：量每次亮多久、灭多久，把节奏说出来。 */
async function watchLamp(page: Page): Promise<string> {
  const flashes = await page.locator('.lamp-art').evaluate((lamp) => new Promise<{ on: number; off: number }[]>((resolve) => {
    const seen: { on: number; off: number }[] = [];
    let changedAt = 0;
    const observer = new MutationObserver(() => {
      const now = performance.now();
      const isLit = lamp.classList.contains('is-lit');
      if (isLit && seen.length > 0) {
        seen.at(-1)!.off = now - changedAt;
      } else if (!isLit && changedAt) {
        seen.push({ on: now - changedAt, off: 0 });
      }
      changedAt = now;
      if (seen.length >= 9) {
        observer.disconnect();
        resolve(seen);
      }
    });
    observer.observe(lamp, { attributeFilter: ['class'] });
  }));
  const end = flashes.findIndex(({ off }) => off > 2_500);
  return flashes.slice(end + 1, end + 5)
    .map(({ on, off }) => (on > 700 ? '长' : '短') + (off > 1_000 && off < 2_500 ? '，停一下，' : ''))
    .join('');
}

test('人在手机页面上，agent 通过 /mcp，一起玩完一局', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const agent = await openRoom(page, baseURL!);
  const agentGame = agent.play();
  await start(page);

  const pulls = await solveLeverStage(page);

  // 手机上切走再回来，页面常会重新打开。局面和聊天都要还在。
  await page.reload();
  await expect(page.getByText(pulls)).toBeVisible();
  await solveLampStage(page, await watchLamp(page));
  await solveChartStage(page);
  await solveSafeStage(page);

  await expect(page.getByRole('heading', { name: '你们出来了！' })).toBeVisible();
  await expect(page.locator('.summary').getByText('0 次', { exact: true })).toBeVisible();
  await expect(page.locator('.beacon.is-lit')).toHaveCount(3);
  // 战报能贴给别人看，所以不能带房间地址。
  await page.getByRole('button', { name: '复制战报' }).click();
  await expect(page.getByRole('button', { name: '复制好了' })).toBeVisible();
  const report = await page.evaluate(() => navigator.clipboard.readText());
  expect(report).toContain('★★★');
  expect(report).toContain('「小C」');
  expect(report).not.toContain('/r/');
  // 五页日志都在聊天里，读完的那本收到了首页。
  await expect(page.locator('.message.is-note')).toHaveCount(5);
  const title = (await page.getByText(/^读完了《/).textContent())!.match(/《(.+)》/)![1];
  expect(await agentGame).toMatchObject({ phase: 'over', strikes: 0, result: { won: true } });
  expect(errors).toEqual([]);

  const oldRoom = page.url();
  await page.getByRole('button', { name: '再来一局' }).click();
  await expect(page.getByText('用邀请码')).toBeVisible();
  expect(page.url()).not.toBe(oldRoom);

  await page.goto('/');
  await expect(page.getByText('最好成绩')).toContainText('按错 0 次');
  await page.getByText(title).click();
  await expect(page.locator('.book.paper p')).toHaveCount(5);
  await expect(page.getByText('还有 3 本在雾里')).toBeVisible();
});

test('按错三次就输，刷新页面也还在结束的画面', async ({ page, baseURL }) => {
  const agent = await openRoom(page, baseURL!);
  const agentGame = agent.play();
  await start(page);
  // 先问出对的，再故意拉别的。
  const colors = await page.locator('.lever-name').allTextContents();
  const plaque = await page.locator('.plaque').textContent();
  const right = (await ask(page, `拉杆从左到右是${colors.join('、')}，铭牌是 ${plaque}`)).match(/先拉(.)色/)![1];
  const wrong = colors.find((color) => color !== right)!;
  for (let strikes = 1; strikes <= 3; strikes += 1) {
    await page.getByRole('button', { name: `${wrong}色拉杆`, exact: true }).click();
    await page.getByRole('button', { name: `拉下${wrong}色拉杆` }).click();
    await expect(page.locator('.strikes i.is-on')).toHaveCount(strikes);
  }
  await expect(page.getByRole('heading', { name: '这次没能出来' })).toBeVisible();
  expect(await agentGame).toMatchObject({ phase: 'over', result: { won: false, reason: 'strikes' } });
  await page.reload();
  await expect(page.getByRole('heading', { name: '这次没能出来' })).toBeVisible();
});

test('别人拿到房间地址也坐不进来，换掉的邀请码用不了', async ({ page, browser, baseURL }) => {
  const agent = await openRoom(page, baseURL!);
  const stranger = await (await browser.newContext({ baseURL })).newPage();
  await stranger.goto(page.url());
  await expect(stranger.getByText('这间房已经有人坐了。')).toBeVisible();

  const before = await page.getByText('用邀请码').textContent();
  await page.getByRole('button', { name: '作废，换一个码' }).click();
  await expect(page.getByText('用邀请码')).not.toHaveText(before!);
  await expect(agent.call('join_room')).rejects.toThrow('not valid');
});

test('连接断了还没发现时，说的话会补发，按钮能再点', async ({ page, baseURL }) => {
  // 像手机切走再回来那样：连接看着还开着，其实什么都传不过去。重新连上才恢复。
  let isDead = false;
  await page.routeWebSocket(/\/ws\//, (ws) => {
    isDead = false;
    const server = ws.connectToServer();
    ws.onMessage((message) => { if (!isDead) server.send(message); });
    server.onMessage((message) => { if (!isDead) ws.send(message); });
  });
  await openAtLamp(page, baseURL!);
  const mine = page.locator('.message.is-person .message-text');
  const send = async (text: string) => {
    await page.getByLabel('给 agent 的话').fill(text);
    await page.getByRole('button', { name: '发送' }).click();
  };
  await send('好');
  await expect(mine).toHaveText(['好']);

  isDead = true;
  const tune = page.getByRole('button', { name: '就停在这个频率' });
  await tune.click();
  await expect(tune).toBeDisabled();
  // 和前面那句一样，也不能当成已经发过了。
  await send('好');
  await send('灯在闪');
  await expect(mine).toHaveText(['好', '好', '灯在闪'], { timeout: 10_000 });
  await expect(tune).toBeEnabled();
  await expect(page.locator('.strikes i.is-on')).toHaveCount(0);

  await page.reload();
  await expect(mine).toHaveText(['好', '好', '灯在闪']);
});

test('声音能关掉，刷新后还记得；点一下短语就说出去', async ({ page, baseURL }) => {
  const agent = await openAtLamp(page, baseURL!);
  const sound = page.getByRole('button', { name: '声音' });
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await sound.click();
  await page.reload();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');

  const quick = page.getByRole('button', { name: '再说一遍？' });
  await expect(quick).toBeHidden();
  await agent.call('say', { text: '灯怎么闪？' });
  await quick.click();
  await expect(page.locator('.message.is-person .message-text').last()).toHaveText('再说一遍？');
  await expect(quick).toBeHidden();
  expect((await agent.call('wait_for_message')).messages_for_you).toContainEqual(expect.stringContaining('再说一遍？'));
});

test('输入法用回车选字时不发出去，再按一次才发', async ({ page, baseURL }) => {
  await openAtLamp(page, baseURL!);
  const input = page.getByLabel('给 agent 的话');
  const mine = page.locator('.message.is-person .message-text');
  await input.fill('灯在闪');
  // Safari 选字时的回车：isComposing 是 false，键码是 229。
  await input.evaluate((element) => element.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true, cancelable: true }),
  ));
  await expect(input).toHaveValue('灯在闪');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(mine).toHaveText(['灯在闪']);
});

test('地址不对时说清楚，还能回首页', async ({ page }) => {
  for (const path of ['/r/short', '/nowhere']) {
    const response = await page.goto(path);
    expect(response!.status()).toBe(404);
    await expect(page.getByText('这个地址找不到')).toBeVisible();
    await expect(page.locator('.harbor')).toBeVisible();
  }
  await page.getByRole('link', { name: '回首页' }).click();
  await expect(page.getByRole('button', { name: '开一间房' })).toBeVisible();
});

test('手机横过来也能玩完一局', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  const agent = await openRoom(page, baseURL!);
  const agentGame = agent.play();
  await start(page);
  await solveLeverStage(page);
  await expectWholeLamp(page);
  await solveLampStage(page, (await page.locator('.lamp-art').getAttribute('aria-label'))!.split('在闪：')[1]);
  await solveChartStage(page);
  await solveSafeStage(page);
  await expect(page.getByRole('heading', { name: '你们出来了！' })).toBeVisible();
  expect(await agentGame).toMatchObject({ phase: 'over', result: { won: true } });
});

for (const [name, width, height, withKeyboard] of [['竖屏', 390, 844, 460], ['横屏', 844, 390, 200], ['大屏手机横屏', 932, 430, 220]] as const) {
  test(`${name}：键盘弹出时收起操作，灯还看得见，收回后操作还在`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height });
    await openAtLamp(page, baseURL!);
    const tune = page.getByRole('button', { name: '就停在这个频率' });
    await expect(tune).toBeVisible();
    await page.getByLabel('给 agent 的话').focus();
    await page.setViewportSize({ width, height: withKeyboard });
    await expect(tune).toBeHidden();
    await expectWholeLamp(page);
    // 安卓上用返回键收起键盘，光标还留在输入框里。
    await page.setViewportSize({ width, height });
    await expect(tune).toBeVisible();
    await expectWholeLamp(page);
  });
}

test('开着键盘把手机横过来，灯也看得见', async ({ page, baseURL }) => {
  await openAtLamp(page, baseURL!);
  const tune = page.getByRole('button', { name: '就停在这个频率' });
  await page.getByLabel('给 agent 的话').focus();
  await page.setViewportSize({ width: 390, height: 460 });
  await expect(tune).toBeHidden();
  await page.setViewportSize({ width: 844, height: 200 });
  await expect(page.locator('.chat')).toHaveCSS('border-left-width', '1px');
  await expect(tune).toBeHidden();
  await expectWholeLamp(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(tune).toBeVisible();
});

test('按住加号会一直加，松手时不多跳一格', async ({ page, baseURL }) => {
  await openAtLamp(page, baseURL!);
  const readout = page.locator('output');
  const plus = page.getByRole('button', { name: '调高一点' });
  await plus.click();
  await expect(readout).toHaveText('3.51');

  await plus.evaluate((button) => button.addEventListener('pointerup', () => {
    button.dataset.atRelease = document.querySelector('output')!.textContent!;
  }));
  await plus.click({ delay: 900 });
  const atRelease = (await plus.getAttribute('data-at-release'))!;
  expect(Number(atRelease)).toBeGreaterThan(3.52);
  await expect(readout).toHaveText(atRelease);

  // 键盘按一下还是加一格。
  await plus.press('Enter');
  await expect(readout).toHaveText((Number(atRelease) + 0.01).toFixed(2));
});

test('手机宽度下，每个页面都没有横向滚动', async ({ page }) => {
  for (const path of ['/', `/r/${createRoomId()}`, '/agents/', '/r/short']) {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
});
