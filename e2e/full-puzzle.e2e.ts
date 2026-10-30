import { test, expect } from '@playwright/test';

async function playToEnd(page: import('@playwright/test').Page, enter: 'L' | 'S') {
  // Map the board: one level, a read, lock in.
  await page.getByRole('button', { name: '+ Add a level' }).click();
  await page.getByRole('button', { name: /Range/ }).click();
  await page.getByRole('button', { name: 'Lock in my map' }).click();
  let entered = false;
  for (let guard = 0; guard < 40; guard++) {
    if (await page.locator('.patname').count()) break;
    const go = page.locator('[data-act="go"]'), l = page.locator(`[data-act="${enter}"]`), h = page.locator('[data-act="H"]');
    if (await go.count()) { await go.focus(); await page.keyboard.press('Enter'); await expect(go).toHaveCount(0); entered = true; }
    else if (!entered && await l.count()) await l.click();
    else if (await h.count()) await h.click();
    else if (await page.locator('[data-act="P"]').count()) await page.locator('[data-act="P"]').click();
    else await page.waitForTimeout(100);
  }
}

test('plays a full practice puzzle and shows the debrief', async ({ page }) => {
  await page.goto('/play.html?mode=practice&seed=p-e2e001&fast=1');
  await expect(page.getByText('Imaginary data. Not a real market.').first()).toBeVisible();
  await playToEnd(page, 'L');
  await expect(page.locator('.patname')).toBeVisible();
  await expect(page.locator('.tilesrow .tile')).toHaveCount(5);
  await expect(page.getByText(/Process \d\/7/)).toBeVisible();
  await expect(page.locator('.card')).toHaveCount(3);
  await expect(page.locator('footer.foot')).toContainText('Educational purposes only. Not investment advice. Imaginary data and simulated trading.');
  const body = await page.locator('main').innerText();
  expect(body).not.toMatch(/\$\d/);
});

test('daily puzzle records stats and shows the countdown, then remembers the result', async ({ page }) => {
  await page.goto('/play.html?fast=1');
  await playToEnd(page, 'S');
  await expect(page.getByText('Next puzzle in')).toBeVisible();
  await expect(page.locator('.stats')).toContainText('1');
  await page.reload();
  await expect(page.getByText('You already played today')).toBeVisible();
});

test('keyboard only: pass every turn scores 0R', async ({ page }) => {
  await page.goto('/play.html?mode=practice&seed=p-keys01&fast=1');
  await page.getByRole('button', { name: /Uptrend/ }).focus(); await page.keyboard.press('Enter');
  await page.keyboard.press('Control+Home').catch(() => {});
  await page.locator('#lock').focus(); await page.keyboard.press('Enter');
  for (let i = 0; i < 5; i++) { await expect(page.locator('#paneltitle')).toHaveText(new RegExp(`^Turn ${i + 1} of 5`)); await page.keyboard.press('p'); }
  await expect(page.locator('.score .you b')).toHaveText('0.0R');
});
