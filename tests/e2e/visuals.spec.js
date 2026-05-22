import { test, expect } from '@playwright/test';

// Lightweight layout-regression tests. We don't pin a pixel-baseline screenshot
// here because Three.js GL output varies by GPU/driver. Instead we verify that
// every interactive control occupies a real on-screen box. This catches the
// historic class of regression where a CSS rename collapses an element to 0×0.

// Containers and chrome — these must occupy a real on-screen box at all times.
const CRITICAL_ELEMENTS = [
  '#round',
  '#turn-text',
  '#play',
  '#reset',
  '#speed',
  '#p1-class',
  '#p2-class',
  '#p1-card',
  '#p2-card',
  '#board',
  '#grid-wrap',
  '#trophies',
  '#chronicle',
];

// Data-driven fills (HP/Mana bars) — width tracks player stats and starts at
// 0% for Mana. Verify only that the element exists and has vertical extent.
const DATA_DRIVEN_FILLS = [
  '#p1-hp-fill',
  '#p2-hp-fill',
  '#p1-pwr-fill',
  '#p2-pwr-fill',
];

test.describe('Layout: visible bounding boxes', () => {
  test('every critical control has width > 0 and height > 0', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => document.fonts.ready.then(() => true));

    for (const sel of CRITICAL_ELEMENTS) {
      const box = await page.locator(sel).first().boundingBox();
      expect(box, `Missing bounding box for ${sel}`).not.toBeNull();
      expect(box.width, `${sel} width`).toBeGreaterThan(0);
      expect(box.height, `${sel} height`).toBeGreaterThan(0);
    }

    // Data-driven fill bars exist and have vertical extent; width is allowed
    // to be 0 because Mana starts empty.
    for (const sel of DATA_DRIVEN_FILLS) {
      const box = await page.locator(sel).first().boundingBox();
      expect(box, `Missing bounding box for ${sel}`).not.toBeNull();
      expect(box.height, `${sel} height`).toBeGreaterThan(0);
    }
  });

  test('canvas matches its grid-wrap container size', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(300); // let initThree resize the canvas
    const wrap = await page.locator('#grid-wrap').boundingBox();
    const canvas = await page.locator('#board').boundingBox();
    expect(wrap).not.toBeNull();
    expect(canvas).not.toBeNull();
    // Allow up to a few px slop for borders/padding.
    expect(Math.abs(canvas.width - wrap.width)).toBeLessThanOrEqual(8);
    expect(Math.abs(canvas.height - wrap.height)).toBeLessThanOrEqual(8);
  });
});
