import * as THREE from "three";
import { $, game, PHASE, dur } from './shared.js';
import { hexesInRange } from './engine.js';

function hexesWithinRadius(cx, cy, r) {
  return hexesInRange(cx, cy, r).map(([x,y]) => ({x, y}));
}

// =========================================================================
// THREE.JS BOARD RENDERER
// =========================================================================
export const HEX_R = 1.0;                       // hex radius in world units (pointy-top)
export const HEX_W = HEX_R * Math.sqrt(3);      // hex width (flat-to-flat)
export const HEX_H = HEX_R * 1.5;               // vertical step between rows

// Design-system palette — velvet + sapphire/amethyst families
export const COLOR_P1 = 0x5c8fde;           // sapphire
export const COLOR_P2 = 0xc270e8;           // amethyst
export const COLOR_TILE = 0x1c1633;         // velvet
export const COLOR_TILE_OBJ = 0x2a1f44;     // velvet-2 (relic glow)
export const COLOR_TILE_P1 = 0x2c5dd8;      // sapphire-deep
export const COLOR_TILE_P2 = 0x8a3fb8;      // amethyst-deep
export const COLOR_TILE_BOTH = 0x6a3066;
export const COLOR_TILE_AOE_P1 = 0x3a6ae8;  // sapphire bright
const COLOR_TILE_AOE_P2 = 0xa050c8;         // amethyst bright
const COLOR_TILE_SHOCK_P1 = 0x4a7af0;
const COLOR_TILE_SHOCK_P2 = 0xb060d0;
const COLOR_TILE_PICKUP = 0xc79a3d;         // gold
export const COLOR_TILE_FROST_P1 = 0x5fbfa5; // verdigris
const COLOR_TILE_FROST_P2 = 0x7ee0c8;       // frost gem
export const COLOR_TILE_ROOTED = 0x5fbfa5;   // verdigris

let scene, camera3, renderer, boardGroup, fxGroup;
let tileMeshes = {};      // "x,y" -> {mesh, baseColor}
let pickupMeshes = {};    // "x,y" -> Group
export let playerMeshes = {};    // "p1"/"p2" -> Group (token + label sprite)

export function hexCenter3(x, y) {
  // Pointy-top, odd-r offset coords. World plane is XZ; Y is up.
  const offset = (y & 1) ? HEX_W / 2 : 0;
  const cx = (game.gridSize - 1) * HEX_W / 2 + HEX_W / 4;
  const cz = (game.gridSize - 1) * HEX_H / 2;
  const wx = offset + x * HEX_W - cx;
  const wz = y * HEX_H - cz;
  return new THREE.Vector3(wx, 0, wz);
}

function makeHexMesh(color) {
  const geo = new THREE.CylinderGeometry(HEX_R * 0.96, HEX_R * 0.96, 0.10, 6, 1);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05, flatShading: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.y = Math.PI / 6;
  // Hex border ring visible from top-down
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    pts.push(new THREE.Vector3(Math.cos(a) * HEX_R * 0.97, 0.06, Math.sin(a) * HEX_R * 0.97));
  }
  const borderGeo = new THREE.BufferGeometry().setFromPoints(pts);
  const line = new THREE.Line(borderGeo, new THREE.LineBasicMaterial({ color: 0x6a4a14 })); // gold-deep
  const group = new THREE.Group();
  group.add(mesh);
  group.add(line);
  group.userData.surface = mesh;
  return group;
}

function makePlayerMesh(who) {
  const baseColor = who === "p1" ? COLOR_P1 : COLOR_P2;
  const group = new THREE.Group();
  // Body: low cylinder pedestal
  const pedGeo = new THREE.CylinderGeometry(0.45, 0.55, 0.2, 16);
  const pedMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.6, metalness: 0.2, emissive: baseColor, emissiveIntensity: 0.3 });
  const ped = new THREE.Mesh(pedGeo, pedMat);
  ped.position.y = 0.2;
  group.add(ped);
  // Crystal/pawn body (pointed cylinder)
  const bodyGeo = new THREE.ConeGeometry(0.4, 1.0, 8);
  const bodyMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.4, metalness: 0.4, emissive: baseColor, emissiveIntensity: 0.4, flatShading: true });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.85;
  group.add(body);
  // Floating emoji label as a sprite
  const sprite = makeTextSprite("?", 256);
  sprite.position.y = 1.7;
  sprite.scale.set(1.2, 1.2, 1);
  group.add(sprite);
  group.userData.body = body;
  group.userData.pedestal = ped;
  group.userData.baseColor = baseColor;
  group.userData.label = sprite;
  return group;
}

function makePickupMesh() {
  const group = new THREE.Group();
  const geo = new THREE.OctahedronGeometry(0.32, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xf0d68a, roughness: 0.25, metalness: 0.8, emissive: 0xc79a3d, emissiveIntensity: 0.6 }); // gold-bright / gold
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.5;
  group.add(mesh);
  group.userData.gem = mesh;
  return group;
}

function makeTextSprite(text, sizePx) {
  const canvas = document.createElement("canvas");
  canvas.width = sizePx; canvas.height = sizePx;
  const ctx = canvas.getContext("2d");
  ctx.font = `${Math.floor(sizePx * 0.78)}px "Apple Color Emoji","Segoe UI Emoji",system-ui,sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, sizePx / 2, sizePx / 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  return new THREE.Sprite(mat);
}

function setSpriteText(sprite, text) {
  const canvas = sprite.material.map.image;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = `${Math.floor(canvas.width * 0.78)}px "Apple Color Emoji","Segoe UI Emoji",system-ui,sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  sprite.material.map.needsUpdate = true;
}

export function initThree() {
  const canvas = $("board");
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0a1f);  // --ink

  camera3 = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  // True top-down camera (preserves 3D meshes, animations, effects)
  camera3.position.set(0, 24, 0.01);
  camera3.lookAt(0, 0, 0);

  const sun = new THREE.DirectionalLight(0xffffff, 1.1);
  sun.position.set(8, 14, 6);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x8868cc, 0.3); // subtle amethyst fill
  fill.position.set(-6, 8, -4);
  scene.add(fill);
  scene.add(new THREE.AmbientLight(0x2a1f44, 0.8)); // velvet-2 ambient

  boardGroup = new THREE.Group();
  scene.add(boardGroup);
  fxGroup = new THREE.Group();
  scene.add(fxGroup);

  resizeRenderer();
  window.addEventListener("resize", resizeRenderer);
  animate3();
}

function resizeRenderer() {
  const canvas = $("board");
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w === 0 || h === 0) { requestAnimationFrame(resizeRenderer); return; }
  renderer.setSize(w, h, false);
  camera3.aspect = w / h;
  camera3.updateProjectionMatrix();
}

const animCallbacks = new Set();
function animate3() {
  requestAnimationFrame(animate3);
  const now = performance.now();
  for (const cb of [...animCallbacks]) {
    if (cb(now)) animCallbacks.delete(cb);
  }
  // Idle gem spin + icon bob
  for (const key in pickupMeshes) {
    const g = pickupMeshes[key];
    // gem is inside a child group from makePickupMesh
    const gemGroup = g.children[0];
    if (gemGroup && gemGroup.userData.gem) {
      gemGroup.userData.gem.rotation.y = now * 0.002;
      gemGroup.userData.gem.position.y = 0.5 + Math.sin(now * 0.003 + g.position.x) * 0.08;
    }
    // Float the icon sprite too
    if (g.userData.iconSprite) {
      g.userData.iconSprite.position.y = 1.15 + Math.sin(now * 0.003 + g.position.x) * 0.08;
    }
  }
  // Pulse player auras
  for (const key in playerMeshes) {
    const g = playerMeshes[key];
    if (g.userData.aura && g.userData.aura.visible) {
      const scale = 1.0 + Math.sin(now * 0.004) * 0.1;
      g.userData.aura.scale.set(scale, scale, scale);
    }
  }
  renderer.render(scene, camera3);
}

export function tween(durationMs, onUpdate, easing) {
  return new Promise(resolve => {
    const start = performance.now();
    const ease = easing || (t => t < 0.5 ? 2*t*t : 1 - Math.pow(-2*t+2, 2)/2);
    const cb = (now) => {
      const t = Math.min(1, (now - start) / Math.max(durationMs, 1));
      onUpdate(ease(t), t);
      if (t >= 1) { resolve(); return true; }
      return false;
    };
    animCallbacks.add(cb);
  });
}

export function buildGrid() {
  // Wipe everything
  while (boardGroup.children.length) boardGroup.remove(boardGroup.children[0]);
  while (fxGroup.children.length) fxGroup.remove(fxGroup.children[0]);
  tileMeshes = {};
  pickupMeshes = {};
  playerMeshes = {};
  $("floats").innerHTML = "";

  for (let y = 0; y < game.gridSize; y++) {
    for (let x = 0; x < game.gridSize; x++) {
      const tile = makeHexMesh(COLOR_TILE);
      const pos = hexCenter3(x, y);
      tile.position.copy(pos);
      tile.userData.x = x; tile.userData.y = y;
      tile.userData.baseColor = COLOR_TILE;
      boardGroup.add(tile);
      tileMeshes[`${x},${y}`] = tile;
    }
  }
}

function setTileColor(x, y, color) {
  const tile = tileMeshes[`${x},${y}`];
  if (!tile) return;
  tile.userData.surface.material.color.setHex(color);
}

function setTileBase(x, y, color) {
  const tile = tileMeshes[`${x},${y}`];
  if (!tile) return;
  tile.userData.baseColor = color;
  tile.userData.surface.material.color.setHex(color);
}

export function flashTile(x, y, color, ms) {
  const tile = tileMeshes[`${x},${y}`];
  if (!tile) return Promise.resolve();
  setTileColor(x, y, color);
  return tween(ms, t => {
    const c1 = new THREE.Color(color);
    const c2 = new THREE.Color(tile.userData.baseColor);
    tile.userData.surface.material.color.copy(c1).lerp(c2, t);
  });
}

export function ensurePlayerMesh(who, p) {
  let g = playerMeshes[who];
  if (!g) {
    g = makePlayerMesh(who);
    boardGroup.add(g);
    playerMeshes[who] = g;
  }
  const pos = hexCenter3(p.x, p.y);
  g.position.set(pos.x, 0, pos.z);
  setSpriteText(g.userData.label, p.hp > 0 ? p.icon : "\u{1F480}");
  const alive = p.hp > 0;
  g.userData.body.material.opacity = alive ? 1 : 0.4;
  g.userData.body.material.transparent = !alive;
  g.userData.pedestal.material.opacity = alive ? 1 : 0.4;
  g.userData.pedestal.material.transparent = !alive;
  // Buff aura glow
  const buffs = p.buffs || [];
  if (buffs.length > 0 && alive) {
    if (!g.userData.aura) {
      const auraGeo = new THREE.RingGeometry(0.5, 0.7, 32);
      auraGeo.rotateX(-Math.PI / 2);
      const auraMat = new THREE.MeshBasicMaterial({
        color: who === "p1" ? 0x44aaff : 0xff44aa,
        transparent: true, opacity: 0.4, side: THREE.DoubleSide
      });
      const aura = new THREE.Mesh(auraGeo, auraMat);
      aura.position.y = 0.15;
      g.add(aura);
      g.userData.aura = aura;
    }
    // Pulse intensity based on number of buffs
    const intensity = Math.min(0.8, 0.3 + buffs.length * 0.1);
    g.userData.aura.material.opacity = intensity;
    g.userData.aura.visible = true;
  } else if (g.userData.aura) {
    g.userData.aura.visible = false;
  }
}

export function renderBoard(s) {
  // Reset all tile colors
  for (const key in tileMeshes) {
    const [x, y] = key.split(",").map(Number);
    setTileBase(x, y, COLOR_TILE);
  }
  // Clear pickup meshes
  for (const key in pickupMeshes) {
    boardGroup.remove(pickupMeshes[key]);
  }
  pickupMeshes = {};

  for (const o of s.objects) {
    setTileBase(o.x, o.y, COLOR_TILE_OBJ);
    const group = new THREE.Group();
    // Floating gem
    const gem = makePickupMesh();
    group.add(gem);
    // Emoji icon sprite above the gem
    if (o.icon) {
      const spr = makeTextSprite(o.icon, 128);
      spr.scale.set(0.8, 0.8, 0.8);
      spr.position.y = 1.15;
      group.add(spr);
      group.userData.iconSprite = spr;
    }
    const pos = hexCenter3(o.x, o.y);
    group.position.copy(pos);
    group.userData.name = o.name || "";
    group.userData.buff_key = o.buff_key || "";
    boardGroup.add(group);
    pickupMeshes[`${o.x},${o.y}`] = group;
  }

  const same = s.player1.x === s.player2.x && s.player1.y === s.player2.y;
  if (same) {
    setTileBase(s.player1.x, s.player1.y, COLOR_TILE_BOTH);
  } else {
    if (s.player1.hp > 0) setTileBase(s.player1.x, s.player1.y, COLOR_TILE_P1);
    if (s.player2.hp > 0) setTileBase(s.player2.x, s.player2.y, COLOR_TILE_P2);
  }
  ensurePlayerMesh("p1", s.player1);
  ensurePlayerMesh("p2", s.player2);
}

export function moveToken(who, fromXY, toXY, ms) {
  const g = playerMeshes[who];
  if (!g) return Promise.resolve();
  const a = hexCenter3(fromXY.x, fromXY.y);
  const b = hexCenter3(toXY.x, toXY.y);
  return tween(ms, t => {
    g.position.x = a.x + (b.x - a.x) * t;
    g.position.z = a.z + (b.z - a.z) * t;
  });
}

export function leapToken(who, fromXY, toXY, ms) {
  const g = playerMeshes[who];
  if (!g) return Promise.resolve();
  const a = hexCenter3(fromXY.x, fromXY.y);
  const b = hexCenter3(toXY.x, toXY.y);
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const peak = Math.max(2, dist * 0.6);
  return tween(ms, (eased, raw) => {
    g.position.x = a.x + (b.x - a.x) * eased;
    g.position.z = a.z + (b.z - a.z) * eased;
    g.position.y = 4 * raw * (1 - raw) * peak;
    const s = 1 + 4 * raw * (1 - raw) * 0.3;
    g.scale.set(s, s, s);
  }).then(() => { g.position.y = 0; g.scale.set(1, 1, 1); });
}

export function shockwaveRing(centerXY, owner, radiusHexes, ms) {
  const c = hexCenter3(centerXY.x, centerXY.y);
  const color = owner === "p1" ? COLOR_P1 : COLOR_P2;
  const endR = HEX_W * (radiusHexes + 0.5);

  // Expanding ring on the ground
  const ringGeo = new THREE.RingGeometry(0.05, 0.15, 48);
  const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.set(c.x, 0.15, c.z);
  ring.rotation.x = -Math.PI / 2;
  fxGroup.add(ring);

  // Central flash sphere
  const flashGeo = new THREE.SphereGeometry(endR * 0.4, 16, 12);
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 });
  const flash = new THREE.Mesh(flashGeo, flashMat);
  flash.position.set(c.x, 0.3, c.z);
  fxGroup.add(flash);

  // Highlight hexes within radius
  const tiles = [];
  for (const h of hexesWithinRadius(centerXY.x, centerXY.y, radiusHexes)) {
    const t = tileMeshes[`${h.x},${h.y}`];
    if (t) {
      tiles.push(t);
      t.userData.surface.material.color.setHex(owner === "p1" ? COLOR_TILE_SHOCK_P1 : COLOR_TILE_SHOCK_P2);
    }
  }

  return tween(ms, (eased, raw) => {
    const r = endR * eased;
    ring.scale.set(r * 6.7, r * 6.7, 1); // ring base radius is 0.15, scale to fit endR
    ring.material.opacity = (1 - raw) * 0.95;
    flash.scale.setScalar(1 - raw * 0.6);
    flash.material.opacity = (1 - raw) * 0.4;
  }).then(() => {
    fxGroup.remove(ring); ringGeo.dispose(); ringMat.dispose();
    fxGroup.remove(flash); flashGeo.dispose(); flashMat.dispose();
    for (const t of tiles) t.userData.surface.material.color.setHex(t.userData.baseColor);
  });
}

export function spellAoeHighlight(centerXY, owner, radiusHexes, ms) {
  const colorTile = owner === "p1" ? COLOR_TILE_AOE_P1 : COLOR_TILE_AOE_P2;
  const tiles = [];
  for (const h of hexesWithinRadius(centerXY.x, centerXY.y, radiusHexes)) {
    const t = tileMeshes[`${h.x},${h.y}`];
    if (t) { tiles.push(t); t.userData.surface.material.color.setHex(colorTile); }
  }
  return new Promise(r => setTimeout(() => {
    for (const t of tiles) t.userData.surface.material.color.setHex(t.userData.baseColor);
    r();
  }, ms));
}

export function pickupFlash(x, y, ms) {
  return flashTile(x, y, COLOR_TILE_PICKUP, ms);
}

function worldToScreen(worldPos) {
  const v = worldPos.clone().project(camera3);
  const canvas = $("board");
  const rect = canvas.getBoundingClientRect();
  const wrapRect = $("grid-wrap").getBoundingClientRect();
  const sx = (v.x * 0.5 + 0.5) * rect.width + (rect.left - wrapRect.left);
  const sy = (-v.y * 0.5 + 0.5) * rect.height + (rect.top - wrapRect.top);
  return { x: sx, y: sy };
}

export function floatNumber(x, y, text, kind) {
  const wp = hexCenter3(x, y); wp.y = 1.5;
  const s = worldToScreen(wp);
  const el = document.createElement("div");
  el.className = `float-num ${kind}`;
  el.textContent = text;
  el.style.left = s.x + "px";
  el.style.top = s.y + "px";
  $("floats").appendChild(el);
  const start = performance.now();
  const total = 1100;
  function frame(now) {
    const k = Math.min(1, (now - start) / total);
    el.style.transform = `translate(-50%, -50%) translateY(${-k * 40}px)`;
    el.style.opacity = (1 - k).toFixed(2);
    if (k < 1) requestAnimationFrame(frame); else el.remove();
  }
  requestAnimationFrame(frame);
}


export function frostNovaEffect(centerXY, owner, radiusHexes, ms) {
  const c = hexCenter3(centerXY.x, centerXY.y);
  const color = owner === "p1" ? COLOR_P1 : COLOR_P2;
  const frostColor = owner === "p1" ? COLOR_TILE_FROST_P1 : COLOR_TILE_FROST_P2;
  const endR = HEX_W * (radiusHexes + 0.5);

  // Expanding frost ring on the ground
  const ringGeo = new THREE.RingGeometry(0.05, 0.15, 48);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x88ccff, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.set(c.x, 0.15, c.z);
  ring.rotation.x = -Math.PI / 2;
  fxGroup.add(ring);

  // Central frost burst sphere
  const flashGeo = new THREE.SphereGeometry(endR * 0.3, 16, 12);
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xaaddff, transparent: true, opacity: 0.5 });
  const flash = new THREE.Mesh(flashGeo, flashMat);
  flash.position.set(c.x, 0.3, c.z);
  fxGroup.add(flash);

  // Highlight hexes within radius with frost color
  const tiles = [];
  for (const h of hexesWithinRadius(centerXY.x, centerXY.y, radiusHexes)) {
    const t = tileMeshes[`${h.x},${h.y}`];
    if (t) {
      tiles.push(t);
      t.userData.surface.material.color.setHex(frostColor);
    }
  }

  return tween(ms, (eased, raw) => {
    const r = endR * eased;
    ring.scale.set(r * 6.7, r * 6.7, 1);
    ring.material.opacity = (1 - raw) * 0.95;
    flash.scale.setScalar(1 - raw * 0.6);
    flash.material.opacity = (1 - raw) * 0.5;
  }).then(() => {
    fxGroup.remove(ring); ringGeo.dispose(); ringMat.dispose();
    fxGroup.remove(flash); flashGeo.dispose(); flashMat.dispose();
    for (const t of tiles) t.userData.surface.material.color.setHex(t.userData.baseColor);
  });
}

export function blinkEffect(fromXY, toXY, owner, ms) {
  const a = hexCenter3(fromXY.x, fromXY.y);
  const b = hexCenter3(toXY.x, toXY.y);
  const color = owner === "p1" ? COLOR_P1 : COLOR_P2;

  // Vanish flash at origin
  const vanishGeo = new THREE.SphereGeometry(0.5, 16, 12);
  const vanishMat = new THREE.MeshBasicMaterial({ color: 0xccddff, transparent: true, opacity: 0.8 });
  const vanish = new THREE.Mesh(vanishGeo, vanishMat);
  vanish.position.set(a.x, 0.5, a.z);
  fxGroup.add(vanish);

  // Appear flash at destination
  const appearGeo = new THREE.SphereGeometry(0.5, 16, 12);
  const appearMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.0 });
  const appear = new THREE.Mesh(appearGeo, appearMat);
  appear.position.set(b.x, 0.5, b.z);
  fxGroup.add(appear);

  return tween(ms, (eased, raw) => {
    // Vanish shrinks and fades
    vanish.scale.setScalar(1 - eased);
    vanish.material.opacity = (1 - eased) * 0.8;
    // Appear grows and brightens
    appear.scale.setScalar(eased);
    appear.material.opacity = eased * 0.8;
  }).then(() => {
    fxGroup.remove(vanish); vanishGeo.dispose(); vanishMat.dispose();
    fxGroup.remove(appear); appearGeo.dispose(); appearMat.dispose();
  });
}

export function rootedPulse(x, y, ms) {
  const tile = tileMeshes[`${x},${y}`];
  if (!tile) return Promise.resolve();
  const frostColor = COLOR_TILE_ROOTED;
  tile.userData.surface.material.color.setHex(frostColor);
  return tween(ms, t => {
    const c1 = new THREE.Color(frostColor);
    const c2 = new THREE.Color(tile.userData.baseColor);
    tile.userData.surface.material.color.copy(c1).lerp(c2, t);
  });
}

export async function animateProjectile(from, to, owner, kind) {
  const a = hexCenter3(from.x, from.y); a.y = 0.9;
  const b = hexCenter3(to.x, to.y); b.y = 0.9;
  const isSpell = kind === "spell";
  const colorHex = owner === "p1" ? COLOR_P1 : COLOR_P2;

  let body;
  if (isSpell) {
    const geo = new THREE.SphereGeometry(0.3, 16, 12);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    body = new THREE.Mesh(geo, mat);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 16, 12),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.4 })
    );
    body.add(halo);
    body.userData.dispose = [geo, mat, halo.geometry, halo.material];
  } else {
    const geo = new THREE.SphereGeometry(0.18, 12, 10);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    body = new THREE.Mesh(geo, mat);
    body.userData.dispose = [geo, mat];
  }
  body.position.copy(a);
  fxGroup.add(body);

  // Tracer line (only for archer)
  let line;
  if (!isSpell) {
    const lineGeo = new THREE.BufferGeometry().setFromPoints([a.clone(), a.clone()]);
    const lineMat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.6 });
    line = new THREE.Line(lineGeo, lineMat);
    fxGroup.add(line);
    body.userData.line = { line, lineGeo, lineMat };
  }

  const flightMs = dur(isSpell ? PHASE.spellFlight : PHASE.arrowFlight);
  const arcPeak = isSpell ? 1.5 : 0.4;
  await tween(flightMs, (eased, raw) => {
    body.position.x = a.x + (b.x - a.x) * eased;
    body.position.z = a.z + (b.z - a.z) * eased;
    body.position.y = a.y + 4 * raw * (1 - raw) * arcPeak;
    if (line) {
      const positions = line.geometry.attributes.position.array;
      positions[3] = body.position.x; positions[4] = body.position.y; positions[5] = body.position.z;
      line.geometry.attributes.position.needsUpdate = true;
    }
  }, isSpell ? (t => t < 0.5 ? 2*t*t : 1 - Math.pow(-2*t+2, 2)/2) : (t => t));

  setTimeout(() => {
    fxGroup.remove(body);
    for (const d of body.userData.dispose || []) d.dispose && d.dispose();
    if (body.userData.line) {
      fxGroup.remove(body.userData.line.line);
      body.userData.line.lineGeo.dispose();
      body.userData.line.lineMat.dispose();
    }
  }, 200);
}