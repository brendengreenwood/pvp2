import { sfx } from './sound.js';
import { $, game, PHASE, dur, sleep } from './shared.js';
import { engineConfig, engineStep, engineReset } from './engine.js';
import { initThree, buildGrid, renderBoard } from './renderer.js';
import {
  renderCard, renderPups, setPhase, setPlayBtn, log, setActiveTurn,
  playEvent, setRound, setBoardStatus, updateChipNames
} from './ui.js';

// =========================================================================
// CONTENT — terminology helpers
// =========================================================================
const CLASS_NAMES = { warrior: "WARRIOR", archer: "ARCHER", caster: "CASTER" };

function toRoman(n) {
  if (n <= 0) return "0";
  const vals = [1000,900,500,400,100,90,50,40,10,9,5,4,1];
  const syms = ["M","CM","D","CD","C","XC","L","XL","X","IX","V","IV","I"];
  let r = "";
  for (let i = 0; i < vals.length; i++) {
    while (n >= vals[i]) { r += syms[i]; n -= vals[i]; }
  }
  return r;
}

// =========================================================================
// GAME LOOP
// =========================================================================
async function playRound(events, finalState) {
  for (const ev of events) await playEvent(ev);
  game.state = finalState;
  setActiveTurn(null);
  renderBoard(game.state);
  renderCard("p1", game.state.player1);
  renderCard("p2", game.state.player2);
  renderPups(game.state);
}

async function startGame() {
  $("win-modal").classList.remove("show");
  game.allInitialPups = null;
  const c1 = $("p1-class").value;
  const c2 = $("p2-class").value;
  const s = engineConfig(c1, c2);
  game.gridSize = s.grid;
  game.state = s;
  game.allInitialPups = s.objects.map(o => ({...o}));
  buildGrid();
  renderBoard(s);
  renderCard("p1", s.player1);
  renderCard("p2", s.player2);
  renderPups(s);
  updateChipNames();
  setBoardStatus("BATTLE JOINED");
  setRound(0);
  log("The duel commences.", "system");
  game.playing = true;
  setPlayBtn(true);
  $("play").disabled = true;
  $("p1-class").disabled = true;
  $("p2-class").disabled = true;
  loop();
}

async function loop() {
  while (game.playing && game.state && !game.state.game_over) {
    const round = engineStep();
    await playRound(round.events, round.final);
    if (game.state.game_over) { showWin(game.state); break; }
    await sleep(dur(PHASE.turnGap));
  }
}

function showWin(s) {
  const modal = $("win-modal");

  // Eyebrow
  let eyebrow, stamp, stampClass;
  if (s.winner === "tie") {
    eyebrow = "A DRAW";
    stamp = "STALEMATE";
    stampClass = "hard";
  } else {
    const w = s.winner === "player1" ? s.player1 : s.player2;
    const wNum = s.winner === "player1" ? "I" : "II";
    eyebrow = `PLAYER ${wNum} · ${(w.class || "").toUpperCase()}`;
    // Stamp based on remaining HP
    const hpPct = w.hp / w.max_hp;
    if (hpPct > 0.8) { stamp = "FLAWLESS"; stampClass = "flawless"; }
    else if (hpPct > 0.4) { stamp = "HARD-FOUGHT"; stampClass = "hard"; }
    else { stamp = "PYRRHIC"; stampClass = "pyrrhic"; }
  }

  $("modal-eyebrow").textContent = eyebrow;
  $("modal-stamp").textContent = stamp;
  $("modal-stamp").className = `arc-victory-stamp ${stampClass}`;
  $("modal-sub").textContent = `${s.player1.class} vs ${s.player2.class}`;

  // Stat ledger
  const stats = $("modal-stats");
  stats.innerHTML = `
    <dt>P1 VITAE</dt><dd>${s.player1.hp.toFixed(1)}</dd>
    <dt>P2 VITAE</dt><dd>${s.player2.hp.toFixed(1)}</dd>
    <dt>P1 MANA</dt><dd>${s.player1.power.toFixed(1)}</dd>
    <dt>P2 MANA</dt><dd>${s.player2.power.toFixed(1)}</dd>
  `;

  modal.classList.add("show");
  game.playing = false;
  $("play").disabled = false;
  setPlayBtn(false);
  $("p1-class").disabled = false;
  $("p2-class").disabled = false;
  setPhase("");
  setBoardStatus("THE DUEL IS DECIDED");
}

async function resetGame() {
  game.playing = false;
  $("win-modal").classList.remove("show");
  game.allInitialPups = null;
  const s = engineReset();
  game.gridSize = s.grid;
  game.state = s;
  game.allInitialPups = s.objects.map(o => ({...o}));
  buildGrid();
  renderBoard(s);
  renderCard("p1", s.player1);
  renderCard("p2", s.player2);
  renderPups(s);
  updateChipNames();
  setActiveTurn(null);
  setBoardStatus("THE ARENA");
  setRound(0);
  log("The field is reset.", "system");
  setPhase("");
  $("play").disabled = false;
  setPlayBtn(false);
  $("p1-class").disabled = false;
  $("p2-class").disabled = false;
}

// =========================================================================
// EVENT WIRING
// =========================================================================
$("play").addEventListener("click", () => { sfx("start"); startGame(); });
$("reset").addEventListener("click", () => { sfx("click"); resetGame(); });
$("play-again").addEventListener("click", () => { sfx("start"); startGame(); });
$("change-classes").addEventListener("click", () => {
  $("win-modal").classList.remove("show");
  resetGame();
});
$("speed").addEventListener("change", e => { game.speedMul = parseFloat(e.target.value); });

// Update cards when class dropdowns change. Re-read both selects so the
// engine reconfigures to the new matchup (engineReset alone re-uses the
// previously stored classes).
function reconfigFromSelects() {
  const c1 = $("p1-class").value;
  const c2 = $("p2-class").value;
  const s = engineConfig(c1, c2);
  game.gridSize = s.grid;
  game.state = s;
  game.allInitialPups = s.objects.map(o => ({...o}));
  buildGrid();
  renderBoard(s);
  renderCard("p1", s.player1);
  renderCard("p2", s.player2);
  renderPups(s);
  updateChipNames();
  setActiveTurn(null);
  setBoardStatus("THE ARENA");
  setRound(0);
  setPhase("");
}
$("p1-class").addEventListener("change", reconfigFromSelects);
$("p2-class").addEventListener("change", reconfigFromSelects);

// =========================================================================
// INIT
// =========================================================================
(async () => {
  const c1 = $("p1-class").value;
  const c2 = $("p2-class").value;
  const s = engineConfig(c1, c2);
  game.gridSize = s.grid;
  game.state = s;
  game.allInitialPups = s.objects.map(o => ({...o}));
  initThree();
  buildGrid();
  renderBoard(s);
  renderCard("p1", s.player1);
  renderCard("p2", s.player2);
  renderPups(s);
  updateChipNames();
  setBoardStatus("THE ARENA");
  setRound(0);
  log("Choose thy champions and commence.", "system");
})();
