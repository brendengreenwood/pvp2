import { sfx } from './sound.js';
import { $, game, PHASE, dur, sleep } from './shared.js';
import { engineConfig, engineStep, engineReset } from './engine.js';
import { initThree, buildGrid, renderBoard } from './renderer.js';
import { renderCard, renderPups, setPhase, setPlayBtn, log, setActiveTurn, playEvent } from './ui.js';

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
  log(`New game: ${c1} vs ${c2}`, "system");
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
  const content = $("modal-content");
  content.classList.remove("p2", "tie");
  let title;
  if (s.winner === "tie") { title = "Tie Game"; content.classList.add("tie"); }
  else if (s.winner === "player1") { title = `${s.player1.class.toUpperCase()} wins! ${s.player1.icon}`; }
  else { title = `${s.player2.class.toUpperCase()} wins! ${s.player2.icon}`; content.classList.add("p2"); }
  $("modal-title").textContent = title;
  $("modal-sub").textContent = `${s.player1.class} vs ${s.player2.class}`;
  $("modal-stats").innerHTML =
    `P1 HP: ${s.player1.hp.toFixed(1)} / Power: ${s.player1.power.toFixed(1)}<br>` +
    `P2 HP: ${s.player2.hp.toFixed(1)} / Power: ${s.player2.power.toFixed(1)}`;
  modal.classList.add("show");
  game.playing = false;
  $("play").disabled = false;
  setPlayBtn(false);
  $("p1-class").disabled = false;
  $("p2-class").disabled = false;
  setPhase("");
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
  setActiveTurn(null);
  log("Game reset", "system");
  setPhase("");
  $("play").disabled = false;
  setPlayBtn(false);
  $("p1-class").disabled = false;
  $("p2-class").disabled = false;
}

$("play").addEventListener("click", () => { sfx("start"); startGame(); });
$("reset").addEventListener("click", () => { sfx("click"); resetGame(); });
$("play-again").addEventListener("click", () => { sfx("start"); startGame(); });
$("change-classes").addEventListener("click", () => {
  $("win-modal").classList.remove("show");
  resetGame();
});
$("speed").addEventListener("change", e => { game.speedMul = parseFloat(e.target.value); });

// Update cards when class dropdowns change
$("p1-class").addEventListener("change", () => { resetGame(); });
$("p2-class").addEventListener("change", () => { resetGame(); });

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
  log("Ready. Pick classes and press Play.", "system");
})();
