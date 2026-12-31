import { expect, test, type Page } from '@playwright/test';
import { createRoomId } from '../shared/roomId';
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

test('人在手机页面上，agent 通过 /mcp，一起玩完一局', async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const agent = await openRoom(page, baseURL!);
  const agentGame = agent.play();
  await start(page);

  const levers = page.locator('.lever');
  const colors = await levers.locator('.lever-name').allTextContents();
  const plaque = await page.locator('.plaque').textContent();
  const pulls = await ask(page, `拉杆从左到右是${colors.join('、')}，铭牌是 ${plaque}`);
  for (const [, color] of pulls.matchAll(/([红蓝黄白绿黑])色/g)) {
    await page.getByRole('button', { name: `${color}色拉杆`, exact: true }).click();
    await page.getByRole('button', { name: `拉下${color}色拉杆` }).click();
    // 第一根拉下后还在拉杆台，第二根拉下就换到信号灯。
    await expect(page.locator('.lever.is-pulled').filter({ hasText: color }).or(page.locator('.lamp-art'))).toBeVisible();
  }

  // 手机上切走再回来，页面常会重新打开。局面和聊天都要还在。
  await page.reload();
  await expect(page.getByText(pulls)).toBeVisible();
  const rhythm = await watchLamp(page);
  const frequency = (await ask(page, `灯在闪：${rhythm}`)).match(/\d\.\d\d/)![0];
  await page.getByLabel('频率旋钮').fill(String(Math.round(Number(frequency) * 100)));
  await expect(page.locator('output')).toHaveText(frequency);
  await page.getByRole('button', { name: '就停在这个频率' }).click();

  const emblem = (await page.locator('.emblem').getAttribute('aria-label'))!.split('：')[1];
  const code = (await ask(page, `柜门上的徽记是${emblem}`)).match(/\d{4}/)![0];
  for (const digit of code) {
    await page.getByRole('button', { name: digit, exact: true }).click();
  }
  await page.getByRole('button', { name: '转动把手' }).click();

  await expect(page.getByRole('heading', { name: '你们出来了！' })).toBeVisible();
  await expect(page.getByText('0 次')).toBeVisible();
  expect(await agentGame).toMatchObject({ phase: 'over', strikes: 0, result: { won: true } });
  expect(errors).toEqual([]);

  const oldRoom = page.url();
  await page.getByRole('button', { name: '再来一局' }).click();
  await expect(page.getByText('用邀请码')).toBeVisible();
  expect(page.url()).not.toBe(oldRoom);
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

test('手机宽度下，每个页面都没有横向滚动', async ({ page }) => {
  for (const path of ['/', `/r/${createRoomId()}`, '/agents/']) {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
});
