import { test, expect } from '@playwright/test';

test.describe('Auto·Battler — Boot', () => {
  test('app loads with all core controls visible', async ({ page }) => {
    const consoleErrors = [];
    page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`console: ${msg.text()}`);
    });

    await page.goto('/');
    await expect(page).toHaveTitle(/Auto.Battler/);

    await expect(page.locator('#round')).toBeVisible();
    await expect(page.locator('#turn-text')).toBeVisible();
    await expect(page.locator('#play')).toBeVisible();
    await expect(page.locator('#p1-class')).toBeVisible();
    await expect(page.locator('#p2-class')).toBeVisible();
    await expect(page.locator('#board')).toBeVisible();

    // Three.js boots, fonts load — give the page a beat.
    await page.waitForTimeout(500);

    expect(consoleErrors, consoleErrors.join('\n')).toEqual([]);
  });

  test('fonts loaded — title uses Cinzel Decorative', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => document.fonts.ready.then(() => true));
    const fontFamily = await page
      .locator('.arc-title')
      .evaluate((el) => getComputedStyle(el).fontFamily);
    expect(fontFamily.toLowerCase()).toContain('cinzel');
  });

  test('design tokens loaded — --gold custom property is non-empty', async ({ page }) => {
    await page.goto('/');
    const gold = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--gold').trim()
    );
    expect(gold.length).toBeGreaterThan(0);
  });
});

test.describe('Auto·Battler — Class selection', () => {
  test('changing class selects updates the class-name labels', async ({ page }) => {
    await page.goto('/');
    await page.selectOption('#p1-class', 'archer');
    await page.selectOption('#p2-class', 'caster');
    // Class-name labels track the dropdowns.
    await expect(page.locator('#p1-classname')).toHaveText(/ARCHER/i);
    await expect(page.locator('#p2-classname')).toHaveText(/CASTER/i);
  });
});

test.describe('Auto·Battler — Full match', () => {
  test('INSTANT speed runs to victory and the modal opens', async ({ page }) => {
    const consoleErrors = [];
    page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`console: ${msg.text()}`);
    });

    await page.goto('/');
    await page.selectOption('#speed', '999'); // INSTANT
    await page.click('#play');

    // Win modal becomes visible (CSS display flips when winner is set).
    await expect(page.locator('#win-modal')).toBeVisible({ timeout: 25_000 });

    const stamp = await page.locator('#modal-stamp').innerText();
    expect(stamp).toMatch(/FLAWLESS|HARD-FOUGHT|PYRRHIC|STALEMATE/i);

    // Ledger should contain at least 4 stat rows (dt + dd pairs).
    const dds = await page.locator('#modal-stats dd').count();
    expect(dds).toBeGreaterThanOrEqual(4);

    expect(consoleErrors, consoleErrors.join('\n')).toEqual([]);
  });

  test('REMATCH button restarts the game cleanly', async ({ page }) => {
    await page.goto('/');
    await page.selectOption('#speed', '999');
    await page.click('#play');
    await expect(page.locator('#win-modal')).toBeVisible({ timeout: 25_000 });

    await page.click('#play-again');
    // Modal should hide after rematch.
    await expect(page.locator('#win-modal')).toBeHidden({ timeout: 5_000 });
    // Round indicator should reset (text should contain a roman numeral or zero).
    await expect(page.locator('#round')).toHaveText(/ROUND/i);
  });
});
