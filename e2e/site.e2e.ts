import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PAGES = ['home', 'play', 'scoreboard', 'learn', 'boardroom', 'about', 'disclosures'];
const live = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'boardroom.json'), 'utf8'));
const news = { generated_at: '2026-10-30T20:15:00.000Z', sources: ['CNBC'], mood: 'mixed', overview: ['Across 2 headlines, the biggest story is earnings.'], themes: [{ name: 'Earnings', n: 2 }], headlines: [{ title: 'A made-up headline', url: 'https://example.com/a', source: 'CNBC', at: '2026-10-30T19:00:00.000Z', themes: ['Earnings'] }] };

/** Fills in a call and locks it. */
async function makeCall(page: Page, dir: string, conf: string) {
  await page.locator(`#rform input[name=dir][value=${dir}] + span`).click();
  await page.locator(`#rform input[name=conf][value=${conf}] + span`).click();
  await page.selectOption('#rreason', 'momentum');
  await page.click('#lockin');
}

test.describe('the site', () => {
  test('has no purple site left and no script errors on any page', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    for (const name of PAGES) {
      await page.goto('/#' + name);
      await expect(page.locator('nav button.active')).toHaveText(name[0].toUpperCase() + name.slice(1));
    }
    const body = await page.locator('body').innerText();
    expect(body).not.toContain('The Lab:');
    expect(body).not.toContain('Imaginary data');
    expect(await page.locator('meta[name=robots]').count()).toBe(0);
    expect(errors).toEqual([]);
  });

  test('keeps the required disclaimers', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.footlegal')).toContainText('Educational purposes only. Not investment advice.');
    await expect(page.locator('#home .simchip').first()).toContainText('EDUCATIONAL SIMULATION');
    await page.goto('/#disclosures');
    for (const h of ['Educational use only', 'Simulated trading', 'Simulated rounds', 'Options carry real risk', 'Your data', 'No brokerage or adviser relationship']) await expect(page.getByRole('heading', { name: h, exact: true })).toBeVisible();
  });

  test('the headline strip is readable with and without the news feed', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#crawl')).toContainText('news feed');
    expect((await page.locator('#crawl').boundingBox())!.height).toBeGreaterThan(10);
    await page.route('**/api/news*', r => r.fulfill({ json: news }));
    await expect(page.locator('#crawl')).toContainText('A made-up headline', { timeout: 8000 });
    expect(await page.locator('#crawl').evaluate(el => getComputedStyle(el).animationName)).toBe('crawl');
  });

  test('the back button works between pages', async ({ page }) => {
    await page.goto('/');
    await page.click('nav [data-page=play]');
    await page.click('nav [data-page=learn]');
    await expect(page.locator('#how')).toBeVisible();
    await page.goBack();
    await expect(page.locator('#play')).toBeVisible();
    await page.goBack();
    await expect(page.locator('#home')).toBeVisible();
  });

  test('every link to a page lands on that page', async ({ page }) => {
    await page.goto('/');
    await page.locator('.feature[data-page=premarket]').click();
    await expect(page.locator('#premarket')).toBeVisible();
    await page.locator('.brand').first().click();
    await page.locator('#homeagents [data-meet="2"]').click();
    await expect(page.locator('#detailname')).toContainText('Shield');
    await page.locator('.sitefoot [data-page=versions]').click();
    await expect(page.locator('#versions')).toBeVisible();
  });
});

test.describe('animation', () => {
  const CONTROLS = 'button, .btn, summary, .seg span, .avatar, [role=button]';

  test('every control on every page has an animation', async ({ page }) => {
    const missing: string[] = [];
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('meeple.player.v1', JSON.stringify({ version: 1, points: 0, rounds: [], unlockAll: true })));
    for (const name of PAGES) {
      await page.goto('/#' + name);
      await page.reload();
      const bad = await page.evaluate(sel => [...document.querySelectorAll<HTMLElement>(sel)].filter(el => el.getBoundingClientRect().width > 0).filter(el => {
        const s = getComputedStyle(el), moves = (t: string) => t.split(',').some(x => parseFloat(x) > 0);
        return !moves(s.transitionDuration) && !moves(s.animationDuration);
      }).map(el => `${el.tagName}.${el.className} "${(el.textContent || '').trim().slice(0, 30)}"`), CONTROLS);
      missing.push(...bad.map(b => `${name}: ${b}`));
    }
    expect(missing).toEqual([]);
  });

  test('buttons lift on hover and throw pixels when pressed', async ({ page }) => {
    await page.goto('/');
    const btn = page.locator('.cta .btn');
    await btn.scrollIntoViewIfNeeded();
    await btn.hover();
    await page.waitForTimeout(300);
    expect(await btn.evaluate(el => getComputedStyle(el).transform)).not.toBe('none');
    const box = (await btn.boundingBox())!;
    await page.mouse.move(box.x + 10, box.y + 10);
    await page.mouse.down();
    await expect(page.locator('.burst i').first()).toBeAttached();
    await page.mouse.up();
  });

  test('stands down for reduced motion and still shows everything', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('.feature').first()).toHaveCSS('opacity', '1');
    const btn = page.locator('#playsample');
    await btn.click();
    await expect(page.locator('.burst')).toHaveCount(0);
    await makeCall(page, 'up', 'low');
    await expect(page.locator('#rresult .headline')).toBeVisible();
    await expect(page.locator('#rresult .drawline').first()).toHaveCSS('stroke-dashoffset', '0px');
  });
});

test.describe('the round', () => {
  test('a daily round scores once and fills the scoreboard', async ({ page }) => {
    await page.goto('/#play');
    await expect(page.locator('#rbrief')).toContainText('SIMULATED EXAMPLE, NOT REAL MARKET DATA');
    await expect(page.locator('#waiting')).toContainText('THE CREW IS WAITING');
    await page.click('#lockin');
    await expect(page.locator('#rhint')).toContainText('Pick a direction');
    await makeCall(page, 'flat', 'high');
    await expect(page.locator('#waiting')).toContainText('THE CREW HAS VOTED');
    await expect(page.locator('#rreveal .agent')).toHaveCount(4);
    await expect(page.locator('#rresult .headline')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#rs3')).toHaveClass(/done/);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('meeple.player.v1')!));
    expect(saved.rounds).toHaveLength(1);
    await page.click('#ragain');
    await expect(page.locator('.playednote')).toBeVisible();
    await makeCall(page, 'flat', 'high');
    await expect(page.locator('#rresult')).toContainText('no points this time', { timeout: 6000 });
    expect((await page.evaluate(() => JSON.parse(localStorage.getItem('meeple.player.v1')!))).points).toBe(saved.points);
    await page.click('nav [data-page=scoreboard]');
    await expect(page.locator('.h2h .h2hside')).toHaveCount(2);
    await expect(page.locator('#youtable tbody tr')).toHaveCount(1);
    await expect(page.locator('#youstats')).toContainText('DAY STREAK');
  });

  test('home shows when today has been played', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#play');
    await makeCall(page, 'up', 'med');
    await page.locator('.brand').first().click();
    await expect(page.locator('#hometoday')).not.toContainText('Not played yet');
  });

  test('practice rounds open Rulebook levels and the payoff diagram works', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#learn');
    await expect(page.locator('#lv3')).toHaveClass(/locked/);
    await expect(page.locator('#payoff')).toBeHidden();
    await page.goto('/#play');
    await page.click('.modetabs [data-mode=practice]');
    await expect(page.locator('#playtitle')).toHaveText('Practice round.');
    const ids = new Set<string>();
    for (let i = 0; i < 3; i++) {
      await makeCall(page, 'up', 'med');
      await expect(page.locator('#rresult')).toContainText('Practice round.');
      ids.add((await page.evaluate(() => JSON.parse(localStorage.getItem('meeple.player.v1')!))).rounds.at(-1).id);
      if (i < 2) await page.click('#rnext');
    }
    expect(ids.size).toBe(3);
    expect((await page.evaluate(() => JSON.parse(localStorage.getItem('meeple.player.v1')!))).points).toBe(0);
    await expect(page.locator('.levelup')).toContainText('LEVEL 3 UNLOCKED');
    await page.locator('.levelup .btn').click();
    await expect(page.locator('#payoff')).toBeVisible();
    await expect(page.locator('#pfsay')).toContainText('makes $3.00');
    await page.locator('#pfprice').fill('95');
    await expect(page.locator('#pfsay')).toContainText('loses $3.00');
    await page.locator('input[name=pfkind][value=put] + span').click();
    await expect(page.locator('#pfgain')).toHaveText('$97.00');
    await expect(page.locator('#pfsay')).toContainText('makes $2.00');
  });

  test('every level can be opened without playing', async ({ page }) => {
    await page.goto('/#learn');
    await page.locator('#lv2 [data-unlockall]').click();
    await expect(page.locator('#lv4 .lvbody')).toBeVisible();
    await expect(page.locator('#ruin .barrow')).toHaveCount(4);
  });
});

test.describe('with the backend connected', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/boardroom', r => r.fulfill({ json: live }));
    await page.route('**/api/news*', r => r.fulfill({ json: news }));
  });

  test('the boardroom, ledger and desks render real data', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/#boardroom');
    await expect(page.locator('#modetext')).toHaveText('AFTER HOURS');
    await expect(page.locator('#decisiontitle')).toHaveText('SPY calls: fade the move.');
    await expect(page.locator('#signals')).toContainText('a dip-and-turn');
    await page.click('nav [data-page=scoreboard]');
    await expect(page.locator('#dashcards')).toContainText('$100,412.50');
    await expect(page.locator('#nbtable tbody tr')).toHaveCount(2);
    await expect(page.locator('#postable')).toContainText('SPY261030C00575000');
    await page.click('nav [data-page=play]');
    await expect(page.locator('#pmchecks')).toContainText('SPY');
    await expect(page.locator('#nwlist')).toContainText('A made-up headline');
    expect(errors).toEqual([]);
  });

  test('the round replays the real session and says so', async ({ page }) => {
    await page.goto('/#play');
    await expect(page.locator('#rbrief')).toContainText('REPLAY OF 2026-10-30 (REAL MARKET DATA)');
    await expect(page.locator('#rbrief')).toContainText('$570.00');
    await page.goto('/#home');
    await expect(page.locator('#homerecord')).toContainText('1 wins · 1 losses');
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('no page scrolls sideways', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('meeple.player.v1', JSON.stringify({ version: 1, points: 0, rounds: [], unlockAll: true })));
    for (const name of PAGES) {
      await page.goto('/#' + name);
      await page.reload();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, name).toBeLessThanOrEqual(0);
    }
  });
});
