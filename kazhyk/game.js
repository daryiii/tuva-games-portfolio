"use strict";

const KazhykRules = (() => {
  const Finish = 10;
  const Faces = ["аът", "хой", "өшкү", "инек"];

  function describe(roll) {
    if (!Array.isArray(roll) || roll.length !== 4 ||
      roll.some(face => !Number.isInteger(face) || face < -1 || face >= Faces.length)) {
      throw new Error("Для хода нужно четыре допустимые стороны.");
    }
    const horses = roll.filter(face => face === 0).length;
    const bonus = !roll.includes(-1) && new Set(roll).size === Faces.length;
    return {horses, bonus, steps: bonus ? 4 : horses};
  }

  class Race {
    constructor() {
      this.positions = [0, 0];
      this.active = 0;
      this.winner = null;
    }

    play(roll) {
      if (this.winner !== null) throw new Error("Партия уже закончилась.");
      const result = describe(roll);
      const player = this.active;
      const before = this.positions[player];
      const after = Math.min(before + result.steps, Finish);
      this.positions[player] = after;

      if (after === Finish) this.winner = player;
      else this.active = 1 - player;
      return {...result, player, before, after, winner: this.winner};
    }
  }

  return {Finish, Faces, Race, describe};
})();

if (typeof module !== "undefined" && module.exports) module.exports = KazhykRules;

if (typeof document !== "undefined") {
  const byId = id => document.getElementById(id);
  const el = {
    menu: byId("main-menu"), game: byId("game-screen"), board: byId("board"),
    guide: byId("throw-guide"),
    play: byId("play"), newGame: byId("new-game"), action: byId("action"),
    turn: byId("turn"), roll: byId("roll"), outcome: byId("outcome"),
    scores: [byId("score-0"), byId("score-1")], players: [byId("player-0"), byId("player-1")],
    modes: [byId("solo"), byId("duo")], music: byId("music"),
    sliders: [byId("music-volume"), byId("effects-volume")],
    values: [byId("music-value"), byId("effects-value")],
    settings: byId("settings"), rules: byId("rules"), inspector: byId("bone-dialog"), finish: byId("finish")
  };
  const wait = time => new Promise(resolve => setTimeout(resolve, time));
  const storageKey = "kazhyk.settings.v2";
  let board;
  let phase = "idle";
  let visibleGame = false;
  let busy = false;
  let pendingFinish = false;
  let mode = 0;
  let menuMode = 0;
  let race = new KazhykRules.Race();
  let effectContext;
  let lastImpact = -1000;
  let volume = [35, 65];
  let aimGesture;

  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved) && saved.length === 2 && saved.every(value => Number.isInteger(value) && value >= 0 && value <= 100)) {
      volume = saved;
    }
  } catch (error) {
    // The game can run in a local browser that disables persistent storage.
  }

  function musicForScreen() {
    el.music.volume = volume[0] / 100;
    el.music.muted = volume[0] === 0;
    const shouldPlay = el.settings.open || (visibleGame && phase !== "finished");
    if (shouldPlay && !document.hidden && volume[0] > 0) {
      if (el.music.paused) el.music.play().catch(() => {});
    } else {
      el.music.pause();
    }
  }
  function enableEffects() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!effectContext && Audio) effectContext = new Audio();
    if (effectContext?.state === "suspended") effectContext.resume().catch(() => {});
  }
  function soundPulse(pitch, level, delay = 0) {
    if (!volume[1] || effectContext?.state !== "running") return;
    const oscillator = effectContext.createOscillator();
    const envelope = effectContext.createGain();
    const start = effectContext.currentTime + delay;
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(pitch, start);
    oscillator.frequency.exponentialRampToValueAtTime(pitch * .55, start + .08);
    envelope.gain.setValueAtTime(Math.max(.001, level * volume[1] / 100), start);
    envelope.gain.exponentialRampToValueAtTime(.001, start + .12);
    oscillator.connect(envelope);
    envelope.connect(effectContext.destination);
    oscillator.start(start);
    oscillator.stop(start + .13);
  }

  function gamePulse(pitch, level, delay) {
    if (visibleGame && !el.settings.open) soundPulse(pitch, level, delay);
  }

  function setAction(label, enabled = true) {
    el.action.firstChild.textContent = label + " ";
    el.action.disabled = !enabled;
  }
  function setOutcome(copy, bonus = false) {
    el.outcome.textContent = copy;
    el.outcome.classList.toggle("bonus", bonus);
  }
  function labelFor(player) {
    return mode ? `Ойнакчы ${player + 1}` : player ? "Удурланыкчынын аъды" : "Силернин аъдыңар";
  }
  function turnName(player) {
    if (mode) return player ? "Ойнакчының Шимчээшкини 2" : "Ойнакчының шимчээшкини 1";
    return player ? "Удурланыкчының унер уези" : "Силернин унер уеңер";
  }
  function updateScores(positions, active = null) {
    el.scores.forEach((score, player) => {
      score.firstChild.textContent = positions[player];
      el.players[player].textContent = labelFor(player);
      score.parentElement.classList.toggle("current", active === player);
    });
  }
  function showFaces(roll, bonus = false) {
    el.roll.replaceChildren();
    el.roll.hidden = !roll;
    if (!roll) return;
    for (const face of roll) {
      const item = document.createElement("div");
      item.className = face === 0 || bonus ? "roll-chip scoring" : "roll-chip";
      item.textContent = KazhykRules.Faces[face] ?? "Ээгизинде";
      el.roll.append(item);
    }
  }

  function menuControls() {
    const resume = phase === "race";
    el.play.firstChild.textContent = resume ? "Уламчылаар " : "Оюнну эгелээр ";
    el.newGame.hidden = !resume;
    el.newGame.disabled = busy;
    el.modes.forEach((button, index) => {
      button.setAttribute("aria-pressed", index === menuMode ? "true" : "false");
    });
    syncAim();
  }
  function canAim() {
    return visibleGame && phase === "race" && !busy && (mode || race.active === 0)
      && !document.querySelector("dialog[open]");
  }
  function syncAim() {
    const ready = canAim();
    el.board.classList.toggle("aim-ready", ready);
    if (!ready) clearAim();
  }
  function clearAim() {
    const pointer = aimGesture?.pointer;
    aimGesture = undefined;
    el.guide.hidden = true;
    if (pointer !== undefined && el.board.hasPointerCapture(pointer)) el.board.releasePointerCapture(pointer);
  }
  function gestureAim(event) {
    return window.KazhykPhysics.aimFromDrag(event.clientX - aimGesture.x,
      event.clientY - aimGesture.y, aimGesture.fullPower);
  }
  function showAim(aim) {
    const [x, y, endX, endY] = board.aimLine(aim);
    const dx = endX - x;
    const dy = endY - y;
    el.guide.style.setProperty("--aim-x", x + "px");
    el.guide.style.setProperty("--aim-y", y + "px");
    el.guide.style.setProperty("--aim-length", Math.hypot(dx, dy) + "px");
    el.guide.style.setProperty("--aim-angle", Math.atan2(dy, dx) + "rad");
    el.guide.style.setProperty("--aim-power", aim.power);
    el.guide.hidden = false;
  }
  function showPendingFinish() {
    if (!pendingFinish || !visibleGame || document.querySelector("dialog[open]")) return;
    pendingFinish = false;
    el.finish.showModal();
  }
  function openMenu() {
    visibleGame = false;
    pendingFinish = false;
    if (el.finish.open) el.finish.close();
    el.game.hidden = true;
    el.menu.hidden = false;
    byId("menu-button").hidden = true;
    menuControls();
    musicForScreen();
    el.play.focus({preventScroll: true});
  }
  function openGame() {
    visibleGame = true;
    el.game.hidden = false;
    el.menu.hidden = true;
    byId("menu-button").hidden = false;
    board ??= window.createKazhykBoard(el.board);
    enableEffects();
    musicForScreen();
    syncAim();
  }
  function startRace() {
    if (el.finish.open) el.finish.close();
    mode = menuMode;
    phase = "race";
    pendingFinish = false;
    race = new KazhykRules.Race();
    openGame();
    board.reset();
    showFaces(null);
    updateScores(race.positions, 0);
    el.turn.textContent = turnName(0);
    setOutcome("Душкен аът бурузу-ле бир базымны бээр.");
    setAction("Кажыктарны октаар");
    el.action.focus({preventScroll: true});
  }
  function stepLabel(result) {
    if (result.bonus) return "Дөрт берге · 4 базым";
    if (result.steps === 0) return "Аът ол-ла черинге артып калган.";
    return `${result.steps} базым`;
  }
  async function cast(player, aim) {
    showFaces(null);
    setOutcome("Хевис кырында кажыктар…");
    const roll = await board.roll(force => {
      const now = performance.now();
      if (force < 1.8 || now - lastImpact < 72) return;
      lastImpact = now;
      gamePulse(235 + force * 11, Math.min(.25, .038 * force));
    }, count => {
      setOutcome(count === 1 ? "Кажык ээгизинге туруп келген. Катап октаар." : "Элээн каш кажыктар ээгизинге туруп келген. Октап тур бис.");
    }, player, aim);
    const result = KazhykRules.describe(roll);
    showFaces(roll, result.bonus);
    board.highlight(roll, result.bonus);
    setOutcome(stepLabel(result), result.bonus);
    if (result.bonus) {
      gamePulse(392, .13);
      gamePulse(523, .12, .17);
    }
    await wait(680);
    return roll;
  }
  async function moveHorse(player, before, after) {
    for (let step = 0; step < after - before; step++) {
      gamePulse(step % 2 ? 138 : 156, .10, step * .19);
    }
    await board.move(player, before, after);
  }
  async function takeTurn(aim = null) {
    busy = true;
    menuControls();
    do {
      const player = race.active;
      const isComputer = !mode && player === 1;
      updateScores(race.positions, player);
      el.turn.textContent = turnName(player);
      setAction(isComputer ? "Удурланыкчының унер уези…" : "Октаары…", false);
      const roll = await cast(player, isComputer ? null : aim);
      const result = race.play(roll);
      await moveHorse(result.player, result.before, result.after);
      updateScores(race.positions, result.winner === null ? race.active : null);

      if (result.winner !== null) {
        phase = "finished";
        const title = mode ? `Ойнакчы ${result.winner + 1} тиилээн` : result.winner === 0 ? "Силер тиилеп алдыңар" : "Удурланыкчы тиилээн";
        el.turn.textContent = title;
        byId("winner").textContent = title;
        setAction("Ам бир ойнаашкын");
        gamePulse(392, .12);
        gamePulse(523, .10, .18);
        musicForScreen();
        pendingFinish = visibleGame;
        showPendingFinish();
        break;
      }
      el.turn.textContent = turnName(race.active);
      if (mode || race.active === 0) {
        setAction("Кажыктарны октаар");
        break;
      }
      setAction("Удурланыкчының унер уези…", false);
      await wait(690);
    } while (true);
    busy = false;
    menuControls();
  }

  el.play.addEventListener("click", () => {
    if (phase === "idle" || phase === "finished") startRace();
    else {
      openGame();
      if (!el.action.disabled) el.action.focus({preventScroll: true});
    }
  });
  el.newGame.addEventListener("click", startRace);
  byId("home").addEventListener("click", () => { if (visibleGame) openMenu(); });
  byId("menu-button").addEventListener("click", openMenu);
  byId("finish-menu").addEventListener("click", openMenu);
  byId("replay").addEventListener("click", startRace);
  el.modes.forEach((button, index) => button.addEventListener("click", () => {
    menuMode = index;
    menuControls();
  }));
  function performAction(aim = null) {
    if (busy) return;
    clearAim();
    enableEffects();
    musicForScreen();
    if (phase === "finished") startRace();
    else if (phase === "race") return takeTurn(aim);
  }
  el.action.addEventListener("click", () => performAction());

  el.board.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || aimGesture || !canAim()) return;
    const rect = el.board.getBoundingClientRect();
    aimGesture = {
      pointer: event.pointerId, x: event.clientX, y: event.clientY,
      fullPower: Math.min(220, rect.width * .38, rect.height * .50)
    };
    el.board.setPointerCapture(event.pointerId);
    showAim({angle: 0, power: 0});
  });
  el.board.addEventListener("pointermove", event => {
    if (aimGesture?.pointer !== event.pointerId) return;
    showAim(gestureAim(event) ?? {angle: 0, power: 0});
  });
  el.board.addEventListener("pointerup", event => {
    if (aimGesture?.pointer !== event.pointerId) return;
    const aim = gestureAim(event);
    clearAim();
    if (aim && canAim()) performAction(aim);
  });
  for (const type of ["pointercancel", "lostpointercapture"]) {
    el.board.addEventListener(type, event => {
      if (aimGesture?.pointer === event.pointerId) clearAim();
    });
  }
  window.addEventListener("blur", clearAim);

  let effectPreviewTimer;
  el.sliders.forEach((slider, index) => {
    slider.value = volume[index];
    el.values[index].textContent = volume[index] + "%";
    slider.addEventListener("input", () => {
      volume[index] = Number(slider.value);
      el.values[index].textContent = slider.value + "%";
      try { localStorage.setItem(storageKey, JSON.stringify(volume)); } catch (error) {}
      if (index === 0) {
        musicForScreen();
      } else {
        clearTimeout(effectPreviewTimer);
        if (!volume[1]) return;
        effectPreviewTimer = setTimeout(() => {
          if (el.settings.open && !document.hidden) soundPulse(301, .228);
        }, 90);
      }
    });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearAim();
    musicForScreen();
  });
  byId("settings-button").addEventListener("click", () => {
    el.settings.showModal();
    syncAim();
    enableEffects();
    musicForScreen();
  });
  el.settings.addEventListener("close", () => {
    clearTimeout(effectPreviewTimer);
    musicForScreen();
    showPendingFinish();
    syncAim();
  });
  byId("help").addEventListener("click", () => el.rules.showModal());
  let viewBone;
  let viewingSide = 0;
  const sideButtons = Array.from(el.inspector.querySelectorAll("[data-face]"));
  byId("inspect").addEventListener("click", () => {
    el.inspector.showModal();
    if (viewBone === undefined) viewBone = window.createKazhykBoneViewer(byId("bone-view"));
    viewBone?.(viewingSide);
  });
  for (const button of sideButtons) {
    button.addEventListener("click", () => {
      viewingSide = Number(button.dataset.face);
      for (const side of sideButtons) side.setAttribute("aria-pressed", String(side === button));
      viewBone?.(viewingSide);
    });
  }
  window.addEventListener("keydown", event => {
    if (event.code === "Escape" && aimGesture) {
      clearAim();
      event.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (!visibleGame || event.code !== "Space" || event.repeat || document.querySelector("dialog[open]") || active?.matches("button, a, input") || el.action.disabled) return;
    event.preventDefault();
    el.action.click();
  });

  menuControls();
}
