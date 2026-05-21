const fs = require('fs');
const lines = fs.readFileSync('index.html', 'utf8').split('\n');

// ENGINE: Lines 823-1354 (1-indexed), so slice(822, 1354)
const engineLines = lines.slice(822, 1354);
let engine = engineLines.join('\n');
// Add export to public API functions and constants
engine = engine.replace(/^function engineConfig/m, 'export function engineConfig');
engine = engine.replace(/^function engineStep/m, 'export function engineStep');
engine = engine.replace(/^function engineReset/m, 'export function engineReset');
engine = engine.replace(/^function engineState/m, 'export function engineState');
engine = engine.replace(/^function getBuffDesc/m, 'export function getBuffDesc');
engine = engine.replace(/^function hexDist/m, 'export function hexDist');
engine = engine.replace(/^function hexNeighbors/m, 'export function hexNeighbors');
engine = engine.replace(/^function inBounds/m, 'export function inBounds');
engine = engine.replace(/^function hexesInRange/m, 'export function hexesInRange');
engine = engine.replace(/^const GRID_SIZE/m, 'export const GRID_SIZE');
engine = engine.replace(/^const POWERUP_DEFS/m, 'export const POWERUP_DEFS');
fs.writeFileSync('js/engine.js', engine);
console.log('engine.js:', engine.length, 'chars');

// RENDERER: Lines 1357-1961 (1-indexed), so slice(1356, 1961)
const rendererLines = lines.slice(1356, 1961);
let renderer = 'import * as THREE from "three";\n\n' + rendererLines.join('\n');
// Export public functions
const rendererExports = [
  'function initThree', 'function buildGrid', 'function renderBoard',
  'function hexCenter3', 'function ensurePlayerMesh', 'function flashTile',
  'function tween', 'function moveToken', 'function leapToken',
  'function shockwaveRing', 'function spellAoeHighlight',
  'function frostNovaEffect', 'function blinkEffect', 'function rootedPulse',
  'function animateProjectile', 'function floatNumber',
];
for (const fn of rendererExports) {
  renderer = renderer.replace(new RegExp('^' + fn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'm'), 'export ' + fn);
}
// Also export const colors and hex constants
const rendererConstExports = [
  'const HEX_R', 'const HEX_W', 'const HEX_H',
  'const COLOR_P1', 'const COLOR_P2', 'const COLOR_TILE',
  'const COLOR_TILE_OBJ', 'const COLOR_TILE_P1', 'const COLOR_TILE_P2',
  'const COLOR_TILE_BOTH', 'const COLOR_TILE_AOE', 'const COLOR_TILE_FROST',
  'const COLOR_TILE_ROOTED', 'const COLOR_TILE_SHOCKWAVE',
];
for (const c of rendererConstExports) {
  renderer = renderer.replace(new RegExp('^' + c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'm'), 'export ' + c);
}
fs.writeFileSync('js/renderer.js', renderer);
console.log('renderer.js:', renderer.length, 'chars');

// UI: Lines 1963-2334 (1-indexed), so slice(1962, 2334)
const uiLines = lines.slice(1962, 2334);
let ui = uiLines.join('\n');
// Add imports at top
ui = `import { sfx } from './sound.js';
import { $, PUP_ICON, PHASE, game, dur, sleep } from './shared.js';
import { getBuffDesc } from './engine.js';
import {
  hexCenter3, renderBoard, ensurePlayerMesh, flashTile,
  moveToken, leapToken, shockwaveRing, spellAoeHighlight,
  frostNovaEffect, blinkEffect, rootedPulse, animateProjectile,
  floatNumber, tween, COLOR_P1, COLOR_P2,
  COLOR_TILE_P1, COLOR_TILE_P2, COLOR_TILE_AOE, COLOR_TILE_FROST,
  COLOR_TILE_SHOCKWAVE,
} from './renderer.js';

` + ui;
// Export public functions
const uiExports = [
  'function renderCard', 'function renderAbilities', 'function renderBuffs',
  'function renderPups', 'function setPhase', 'function setPlayBtn',
  'function log', 'function setActiveTurn', 'function playEvent',
  'function hexNeighborsObj', 'function hexesWithinRadius',
];
for (const fn of uiExports) {
  ui = ui.replace(new RegExp('^' + fn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'm'), 'export ' + fn);
}
fs.writeFileSync('js/ui.js', ui);
console.log('ui.js:', ui.length, 'chars');

// MAIN: Lines 2336-2449 (1-indexed), so slice(2335, 2449)
const mainLines = lines.slice(2335, 2449);
let main = `import { sfx } from './sound.js';
import { $, game, PHASE, dur, sleep } from './shared.js';
import { engineConfig, engineStep, engineReset } from './engine.js';
import { initThree, buildGrid, renderBoard } from './renderer.js';
import { renderCard, renderPups, setPhase, setPlayBtn, log, setActiveTurn, playEvent } from './ui.js';

` + mainLines.join('\n');
fs.writeFileSync('js/main.js', main);
console.log('main.js:', main.length, 'chars');

console.log('Done!');
