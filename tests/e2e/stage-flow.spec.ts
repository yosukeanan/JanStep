import { expect, test, type Page } from '@playwright/test';

let consoleErrors: string[] = [];
test.beforeEach(({ page }) => {
  consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
});
test.afterEach(() => expect(consoleErrors).toEqual([]));

const tile = (page: Page, short: string) => page.getByTestId('player-hand').locator(`button[data-tile="${short}"]`).last();

/** 1タップ目で選択、2タップ目で打牌 */
async function discard(page: Page, short: string) {
  await tile(page, short).click();
  await expect(tile(page, short)).toHaveAttribute('aria-pressed', 'true');
  await tile(page, short).click();
}

async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

/** 局が終わるまで、ツモ・ロンは行い、鳴きは見送り、右端の牌を捨て続ける */
async function playRound(page: Page) {
  const result = page.getByTestId('round-result');
  const tsumo = page.getByTestId('action-tsumo');
  const ron = page.getByTestId('action-ron');
  const pass = page.getByTestId('action-pass');
  const hand = page.getByTestId('player-hand').locator('button[data-tile]:enabled').last();
  const next = result.or(tsumo).or(ron).or(pass).or(hand).first();
  for (let i = 0; i < 80; i++) {
    await next.waitFor();
    if (await result.isVisible()) return;
    if (await tsumo.isVisible()) await tsumo.click();
    else if (await ron.isVisible()) await ron.click();
    else if (await pass.isVisible()) await pass.click();
    else {
      const wall = await page.getByTestId('game-table').getAttribute('data-phase');
      if (wall !== 'PLAYER_TURN') continue;
      await hand.click();
      await hand.click();
    }
  }
  throw new Error('局が終わらない');
}

test('ホーム → Stage 1 クリア → 結果画面は静止 → リロード後も進捗が残る', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('stage-card-1')).not.toHaveAttribute('data-cleared', 'true');
  await page.getByTestId('stage-card-1').click();
  await expect(page.getByTestId('stage-intro')).toBeVisible();
  await page.getByTestId('stage-start').click();

  await expect(page.getByTestId('stage-guide')).toContainText('東');
  await expectNoHorizontalScroll(page);
  await discard(page, '1z');
  await page.getByTestId('action-tsumo').click();
  await expect(page.getByTestId('result-outcome')).toBeVisible();

  // 自動で次へ進まない（CPUディレイ400msの数倍待っても変化しない）
  const before = await page.getByTestId('round-result').innerText();
  await page.waitForTimeout(3000);
  expect(await page.getByTestId('round-result').innerText()).toBe(before);

  await page.getByTestId('result-next').click();
  await discard(page, '9m');
  await discard(page, '1z');
  await page.getByTestId('action-tsumo').click();
  await expect(page.getByTestId('result-outcome')).toContainText('ステージクリア');
  await page.getByTestId('result-exit').click();

  await expect(page.getByTestId('stage-card-1')).toHaveAttribute('data-cleared', 'true');
  await page.reload();
  await expect(page.getByTestId('stage-card-1')).toHaveAttribute('data-cleared', 'true');
  await page.getByTestId('open-collection').click();
  await expect(page.getByTestId('yaku-card-menzen_tsumo')).toHaveAttribute('data-count', '2');
});

test('鳴き警告: 罠のチーは確認され、鳴くと失敗、やり直してパスできる', async ({ page }) => {
  await page.goto('/#/stage/3');
  await page.getByTestId('stage-start').click();
  await discard(page, '2z');
  await page.getByTestId('action-chi').click();
  await expect(page.getByTestId('call-warning')).toBeVisible();
  await page.getByTestId('call-warning-proceed').click();
  await page.getByTestId('stage-guide-retry').click();

  await discard(page, '2z');
  await page.getByTestId('action-chi').click();
  await page.getByTestId('call-warning-pass').click();
  await page.getByTestId('action-riichi').click();
  await discard(page, '1z');
  await page.getByTestId('action-ron').click();
  await expect(page.getByTestId('result-yaku')).toContainText('リーチ');
});

test('フリー1局戦を完走し、補助輪の切替が即座に反映される', async ({ page }) => {
  await page.goto('/?seed=11#/free');
  await page.getByTestId('free-length-single').click();
  await page.getByTestId('free-start').click();

  await expect(page.getByTestId('shanten')).toBeVisible();
  await expect(page.getByTestId('yaku-hints')).toBeVisible();
  await page.getByTestId('assist-hint').click();
  await expect(page.getByTestId('shanten')).toBeVisible();
  await expect(page.getByTestId('yaku-hints')).toHaveCount(0);
  await page.getByTestId('assist-off').click();
  await expect(page.getByTestId('advisor-banner')).toHaveCount(0);
  await page.getByTestId('assist-full').click();
  await expect(page.getByTestId('advisor-banner')).toBeVisible();

  await page.getByTestId('open-yaku').click();
  await expect(page.getByTestId('yaku-drawer')).toBeVisible();
  await page.getByTestId('yaku-drawer-close').click();
  await expect(page.getByTestId('yaku-drawer')).toHaveCount(0);

  await playRound(page);
  await expectNoHorizontalScroll(page);
  await page.getByTestId('result-next').click();
  await expect(page.getByTestId('result-ranking')).toBeVisible();
  await page.getByTestId('result-exit').click();
  await expect(page.getByTestId('home-screen')).toBeVisible();
});
