'use strict';

const words = [
  {answer: 'Баглааш', files: ['post-steppe', 'post-carving']},
  {answer: 'Довурзак', files: ['cap-braid', 'cap-portrait']},
  {answer: 'Аптараа', files: ['chest-carved', 'chest-painted']},
  {answer: 'Салчак Тока', files: ['toka-portrait', 'toka-cover']},
  {answer: 'Ийме', files: ['iime-dunes', 'iime-pass']},
  {answer: 'Хараача', files: ['yurt-roof']},
  {answer: 'Игил', files: ['igil-carved', 'igil-old', 'igil-player']},
  {answer: 'Итпик', files: ['hoopoe']},
  {answer: 'Боошкун', files: ['braid-detail', 'braid-outfit']},
  {answer: 'Саң', files: ['sang-prep', 'sang-fire', 'sang-smoke']},
];

const translations = {
  title: 'Сөстү тып', start: 'Оюнну эгелээр', continue: 'Уламчылаар', levels: 'Деңнелдер',
  rules: 'Канчаар ойнаарыл', settings: 'Таарыштырылгалар', sound: 'Оюннуң уну',
  on: 'Кыпсыпкаан', off: 'Өжүрүпкаан', menu: 'Менюда', close: 'Хаар',
  instruction: 'Чуруктарны сайгарып көргеш, үжүктерден сөстү чыып ал.',
  returnLetter: 'Үжүктү чыындыже эгидерде, харыыда үжүктү базывыт.',
  hints: 'Айтыышкыннар', coin: 'Чоос', reveal: 'Үжүктү ажыдар',
  revealInstruction: 'Үжүктү ажыдар дээн көзенекти шилип ал.',
  remove: 'Ийи артык үжүктү ап кааптар', noCoins: 'Чоос чедишпес.',
  cancel: 'Дедир эгидер', correct: 'Шын-дыр!', wrong: 'База катап шенеп көр.',
  next: 'Дараазында деңнел', passed: 'Деңнел эрткен', locked: 'Деңнел хагдынган',
  answer: 'Харыы', complete: 'Шупту деңнелдер эрткен!',
};

const distractorLetters = Array.from('ӨҢҮЧЫКМНИТБАЕЛОРУДПСЭЙЖВХЗГШФ');
const storageKey = 'sostu-typ-progress-v1';
const topBar = document.querySelector('#top');
const screen = document.querySelector('#screen');
const dialog = document.querySelector('#dialog');

function shuffled(items, seed) {
  const values = [...items];
  for (let i = values.length - 1; i > 0; i--) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

const levels = words.map((word, i) => {
  const groups = word.answer.toUpperCase().split(' ').map(text => Array.from(text));
  const answer = groups.flat();
  const extraCount = answer.length > 8 ? 6 : 12 - answer.length;
  const extras = shuffled(distractorLetters.filter(letter => !answer.includes(letter)), 703 + i * 2719)
    .slice(0, extraCount);
  const tiles = shuffled([
    ...answer.map(letter => ({letter, extra: false})),
    ...extras.map(letter => ({letter, extra: true})),
  ], 2343 + i * 61);
  return {...word, groups, answer, tiles};
});

function blank(level) {
  return {slots: Array(level.answer.length).fill(null), fixed: [], removed: [], hints: 0};
}

function isIndex(value, count) {
  return Number.isInteger(value) && value >= 0 && value < count;
}

function restore() {
  const defaults = {cleared: 0, coins: 5, sound: true, draft: blank(levels[0])};
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey));
  } catch {
    return defaults;
  }
  if (!saved || typeof saved !== 'object') return defaults;
  const cleared = isIndex(saved.cleared, levels.length + 1) ? saved.cleared : 0;
  const coins = isIndex(saved.coins, 5 + levels.length + 1) ? saved.coins : 5;
  const sound = saved.sound !== false;
  const level = levels[cleared];
  if (!level) return {cleared, coins, sound, draft: null};
  const source = saved.draft;
  const draft = blank(level);
  if (!source || !Array.isArray(source.slots) || !Array.isArray(source.fixed) || !Array.isArray(source.removed)) {
    return {cleared, coins, sound, draft};
  }
  draft.removed = [...new Set(source.removed.filter(index => level.tiles[index]?.extra && isIndex(index, level.tiles.length)))];
  const occupied = new Set(draft.removed);
  draft.slots = draft.slots.map((_, slot) => {
    const index = source.slots[slot];
    if (!isIndex(index, level.tiles.length) || occupied.has(index)) return null;
    occupied.add(index);
    return index;
  });
  draft.fixed = [...new Set(source.fixed.filter(slot =>
    isIndex(slot, level.answer.length) && level.tiles[draft.slots[slot]]?.letter === level.answer[slot]))];
  draft.hints = Math.max(Number.isInteger(source.hints) && source.hints > 0 ? 1 : 0, draft.fixed.length + draft.removed.length);
  return {cleared, coins, sound, draft};
}

const progress = restore();

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(progress));
  } catch {
    // The puzzle remains usable for the current page session.
  }
}

const gallery = {index: 0, zoom: null};
let view = 'home';
let levelIndex = 0;
let chooseSlot = false;
let feedback = '';
let justSolved = false;

const drawn = new Map();

function ornament(kind, solved = 0) {
  const key = kind + solved;
  if (drawn.has(key)) return drawn.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = kind === 'coin' ? 200 : 690;
  const c = canvas.getContext('2d');
  c.translate(canvas.width / 2, canvas.height / 2);
  c.scale(canvas.width / 2, canvas.height / 2);
  const full = Math.PI * 2;

  function circle(radius, color, width = .004) {
    c.beginPath();
    c.arc(0, 0, radius, 0, full);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  function disk(radius, color) {
    c.beginPath();
    c.arc(0, 0, radius, 0, full);
    c.fillStyle = color;
    c.fill();
  }
  function stepBand(radius, height, count, line, width) {
    for (let i = 0; i < count; i++) {
      const phase = full * i / count;
      const path = [[0,0],[.15,0],[.15,1],[.81,1],[.81,.35],[.42,.35],[.42,.72],[.6,.72],[.6,.53]];
      c.beginPath();
      path.forEach(([fraction, depth], j) => {
        const a = phase + fraction * full / count;
        const r = radius + depth * height;
        const point = [Math.cos(a) * r, Math.sin(a) * r];
        if (j === 0) c.moveTo(...point);
        else c.lineTo(...point);
      });
      c.strokeStyle = line;
      c.lineWidth = width;
      c.stroke();
    }
  }

  if (kind === 'coin') {
    const metal = c.createLinearGradient(-.7, -.9, .8, .83);
    metal.addColorStop(0, '#f4dfa1');
    metal.addColorStop(.33, '#b67441');
    metal.addColorStop(.56, '#deb57d');
    metal.addColorStop(1, '#865435');
    disk(.98, '#382131');
    disk(.944, metal);
    disk(.875, '#754730');
    circle(.9, '#fce1a6', .016);
    circle(.86, '#bb8354', .015);
    circle(.625, '#deb67d', .028);
    stepBand(.686, .127, 19, '#edd198', .029);
    circle(.562, '#dbad75', .016);
    const field = c.createRadialGradient(-.24, -.25, .07, 0, 0, .54);
    field.addColorStop(0, '#9b6039');
    field.addColorStop(1, '#613829');
    disk(.536, field);

    const mark = [[0,-.453],[.206,-.25],[.088,-.13],[-.046,-.258],[-.279,-.025],
      [-.169,.087],[-.031,-.052],[.117,.102],[-.008,.223]];
    for (let i = 0; i < 4; i++) {
      c.save();
      c.rotate(i * Math.PI / 2);
      c.beginPath();
      mark.forEach(([x, y], j) => j ? c.lineTo(x, y) : c.moveTo(x, y));
      c.lineWidth = .064;
      c.strokeStyle = '#523224';
      c.stroke();
      c.translate(-.005, -.008);
      c.lineWidth = .043;
      c.strokeStyle = '#ecd298';
      c.stroke();
      c.restore();
    }
  } else {
    disk(.96, '#392843');
    disk(.92, '#25182e');
    circle(.96, '#dbb1e286', .004);
    circle(.925, '#e8b5ed3b', .005);
    circle(.88, '#cca6d3b0', .006);
    disk(.852, '#3c2b46');
    circle(.851, '#d6a8e08a', .003);
    stepBand(.881, .031, 58, '#ad89ba95', .0042);
    circle(.767, '#e1c0ee68', .008);
    stepBand(.781, .043, 38, '#c2a0d385', .007);
    circle(.671, '#ddc0ed90', .004);
    circle(.684, '#ddc0ed42', .012);
    const start = -Math.PI / 2;
    for (let i = 0; i < 10; i++) {
      const angle = start + i * full / 10;
      const filled = i < solved;
      c.beginPath();
      c.arc(0, 0, .746, angle - .293, angle + .293);
      c.arc(0, 0, .713, angle + .293, angle - .293, true);
      c.closePath();
      c.fillStyle = filled ? '#dcb482' : '#74557a';
      c.fill();
      c.save();
      c.rotate(angle);
      c.beginPath();
      c.moveTo(.54, 0);
      c.lineTo(.607, -.052);
      c.lineTo(.665, 0);
      c.lineTo(.607, .052);
      c.closePath();
      c.fillStyle = filled ? '#d5a77d' : '#684977';
      c.fill();
      c.restore();
    }
    const inner = c.createRadialGradient(-.14,-.24,.11,0,0,.66);
    inner.addColorStop(0,'#694573');
    inner.addColorStop(1,'#2d1e36');
    disk(.656,inner);
    stepBand(.447,.103,17,'#c7a6d742',.005);
    circle(.378,'#d7adf266',.005);
    for (let i = 0; i < 4; i++) {
      c.save();
      c.rotate(i * Math.PI / 2);
      c.beginPath();
      c.moveTo(.48,-.10);
      c.lineTo(.57,0);
      c.lineTo(.48,.10);
      c.lineTo(.37,0);
      c.closePath();
      c.strokeStyle = '#d9afe479';
      c.stroke();
      c.restore();
    }
  }
  const uri = canvas.toDataURL('image/png');
  drawn.set(key, uri);
  return uri;
}

const coin = ornament('coin');
const iconCoin = className => `<img class="${className}" src="${coin}" alt="">`;
const asset = key => window.SOSTU_ASSETS?.[key] ?? `assets/${key}.webp`;
const levelLabel = index => `${levels.length} деңнелдин ${index + 1} дугаар деңнели`;
const imageLabel = index => `Чурук ${index + 1}`;
const button = (label, action, className = 'action', tail = '') =>
  `<button type="button" class="${className}" data-action="${action}">${label}${tail ? ` <span aria-hidden="true">${tail}</span>` : ''}</button>`;

function header() {
  const left = view === 'home'
    ? button(translations.rules, 'rules', 'top-button')
    : `<button class="icon" type="button" data-action="home" aria-label="${translations.menu}"><span aria-hidden="true">←</span></button>`;
  topBar.innerHTML = `
    <div class="top-left">${left}</div>
    <div class="top-right">
      <div class="balance">${iconCoin('mini-coin')} <strong>${progress.coins}</strong><span>${translations.coin}</span></div>
      <button class="icon" type="button" data-action="settings" title="${translations.settings}" aria-label="${translations.settings}"><span class="gear" aria-hidden="true"></span></button>
    </div>`;
}

function home() {
  return `<section class="hero" aria-labelledby="title">
    <div class="hero-content">
      <h1 id="title">Сөстү <span>тып</span></h1>
      <p>${translations.instruction}</p>
      <div class="actions">
        ${button(progress.cleared || progress.draft?.slots.some(value => value !== null) ? translations.continue : translations.start, 'continue', 'action', '→')}
        ${button(translations.levels, 'levels', 'ghost', '↗')}
      </div>
    </div>
    <div class="hero-art" aria-hidden="true">
      <img class="hero-ring" src="${ornament('ring', progress.cleared)}" alt="">
      <div class="hero-photo"><img src="${asset('home-portrait')}" alt="" fetchpriority="high"></div>
      ${iconCoin('hero-talisman')}
    </div>
  </section>`;
}

function clueThumbs(level, selected, action) {
  if (level.files.length < 2) return '';
  return `<div class="previews">${level.files.map((file, i) =>
    `<button type="button" class="thumb" data-action="${action}" data-image="${i}" aria-label="Чурук ${i + 1}" aria-pressed="${selected === i}">
       <img src="${asset(file)}" alt="">
     </button>`).join('')}</div>`;
}

function clue(level) {
  const i = gallery.index;
  const active = asset(level.files[i]);
  return `<div class="clue-stack">
    <button class="clue clue-main" type="button" data-action="zoom" aria-label="${imageLabel(i)}">
      <img class="wash" src="${active}" alt="" aria-hidden="true">
      <img class="illustration" src="${active}" alt="Чурук ${i + 1}">
      <span class="enlarge" aria-hidden="true"></span>
    </button>
    ${clueThumbs(level, i, 'image')}
  </div>`;
}

function puzzle() {
  const level = levels[levelIndex];
  const {slots, fixed, removed} = progress.draft;
  const slot = i => {
    const shown = slots[i] === null ? '' : level.tiles[slots[i]].letter;
    const classes = ['answer-slot', shown && 'filled', fixed.includes(i) && 'fixed'].filter(Boolean).join(' ');
    return `<button class="${classes}" type="button" data-action="slot" data-slot="${i}" aria-label="${i + 1}${shown ? ' · ' + shown : ''}" ${fixed.includes(i) ? 'disabled' : ''}>${shown}</button>`;
  };
  let position = 0;
  const wordWidths = level.groups.map(group => `minmax(0, ${group.length}fr)`).join(' ');
  const slotsHtml = level.groups.map(group => `<div class="answer-group">${group.map(() => slot(position++)).join('')}</div>`).join('');
  const letters = level.tiles.map(({letter}, i) => {
    const isUsed = slots.includes(i);
    const isRemoved = removed.includes(i);
    return `<button type="button" class="letter${isUsed ? ' used' : ''}${isRemoved ? ' removed' : ''}" data-action="tile" data-tile="${i}" ${isUsed || isRemoved || chooseSlot ? 'disabled' : ''}>${letter}</button>`;
  }).join('');
  const removedAll = level.tiles.filter(tile => tile.extra).length - removed.length < 2;
  return `<section class="play">
    <div>
      <p class="play-info">${levelLabel(levelIndex)}</p>
      ${clue(level)}
    </div>
    <div class="play-board">
      <p class="play-note">${translations.instruction}</p>
      <div class="answer-line ${chooseSlot ? 'selecting' : ''} ${feedback === translations.wrong ? 'wrong' : ''}" style="--word-widths: ${wordWidths}">${slotsHtml}</div>
      <div class="feedback" aria-live="polite">${feedback}</div>
      <div class="letters" style="--columns:${level.tiles.length > 12 ? 8 : 6}">${letters}</div>
      ${chooseSlot ? `<div class="choose-instruction" aria-live="polite">${translations.revealInstruction}
        ${button(translations.cancel, 'cancel', 'top-button')}</div>` : `
      <div class="hints" aria-label="${translations.hints}">
        <button class="hint-button" type="button" data-action="hint-reveal">${translations.reveal}<span class="hint-price">${iconCoin('')} 2 чоос дээш</span></button>
        <button class="hint-button" type="button" data-action="hint-remove" ${removedAll ? 'disabled' : ''}>${translations.remove}<span class="hint-price">${iconCoin('')} 1 чоос дээш</span></button>
      </div>`}
    </div>
  </section>`;
}

function mapView() {
  const dots = levels.map((_, i) => {
    const a = (i / levels.length - .25) * Math.PI * 2;
    const done = i < progress.cleared;
    const current = i === progress.cleared;
    const x = 50 + 36 * Math.cos(a);
    const y = 50 + 36 * Math.sin(a);
    return `<button type="button" class="level-tile ${done ? 'done' : current ? 'current' : ''}"
      data-action="open-level" data-level="${i}" style="--x:${x}%;--y:${y}%"
      aria-label="${i + 1}${done ? ' · ' + translations.passed : current ? '' : ' · ' + translations.locked}"
      ${done || current ? '' : 'disabled'}>${i + 1}</button>`;
  }).join('');
  return `<section class="levels">
    <h2>${progress.cleared === levels.length ? translations.complete : translations.levels}</h2>
    <div class="levels-ring">
      <img class="levels-etch" src="${ornament('ring', progress.cleared)}" alt="">
      <div class="levels-center">${iconCoin('')}<strong>${progress.cleared} / ${levels.length}</strong></div>
      ${dots}
    </div>
  </section>`;
}

function result() {
  const level = levels[levelIndex];
  const next = justSolved && progress.cleared < levels.length;
  const finished = justSolved && progress.cleared === levels.length;
  return `<section class="result">
    <div>
      <p class="play-info">${levelLabel(levelIndex)}</p>
      ${clue(level)}
    </div>
    <div class="result-content">
      <h2>${finished ? translations.complete : justSolved ? translations.correct : translations.passed}</h2>
      <p>${translations.answer}</p>
      <strong class="answer-result">${level.groups.map(group => group.join('')).join(' ')}</strong>
      <div class="actions">
        ${next ? button(translations.next, 'continue', 'action', '→') : ''}
        ${button(translations.levels, 'levels', next ? 'ghost' : 'action', '↗')}
      </div>
    </div>
  </section>`;
}

const views = {home, play: puzzle, levels: mapView, result};

function render() {
  header();
  screen.innerHTML = views[view]();
}

function go(target, {scroll = true} = {}) {
  if (dialog.open) dialog.close();
  view = target;
  if (scroll) window.scrollTo(0, 0);
  render();
  const start = screen.querySelector('h1,h2,.play-info');
  if (start) {
    start.tabIndex = -1;
    start.focus({preventScroll: true});
  }
}

function openLevel(i) {
  if (!isIndex(i, levels.length) || i > progress.cleared) return;
  levelIndex = i;
  gallery.index = 0;
  chooseSlot = false;
  feedback = '';
  justSolved = false;
  go(i < progress.cleared ? 'result' : 'play');
}

function modal(title, content, wide = false) {
  dialog.classList.toggle('image-dialog', wide);
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<div class="dialog-top">${wide ? '' : `<h2>${title}</h2>`}
    <button type="button" class="icon" data-action="close" aria-label="${translations.close}">×</button></div>
    ${content}`;
  if (!dialog.open) dialog.showModal();
}

function zoom() {
  const level = levels[levelIndex];
  modal(imageLabel(gallery.zoom),
    `<img class="zoom-image" src="${asset(level.files[gallery.zoom])}" alt="Чурук ${gallery.zoom + 1}">
    ${clueThumbs(level, gallery.zoom, 'zoom-image')}`, true);
}

function settings() {
  modal(translations.settings,
    `<div class="toggle-row"><span>${translations.sound}</span>
    <button type="button" class="top-button" data-action="toggle-sound" aria-pressed="${progress.sound}">
      ${progress.sound ? translations.on : translations.off}</button></div>`);
}

let context;

function sound(event) {
  if (!progress.sound) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    context ||= new Audio();
    if (context.state === 'suspended') context.resume().catch(() => {});
    const now = context.currentTime;
    const tones = {
      tile: [[1050, 0, .065, .063], [1770, 0, .035, .023]],
      back: [[670, 0, .058, .047], [1040, 0, .037, .017]],
      coin: [[1390, 0, .113, .056], [2120, .024, .17, .039], [2910, .027, .087, .016]],
      success: [[523.25, 0, .21, .075], [659.25, .085, .24, .067], [783.99, .17, .36, .079]],
      wrong: [[392, 0, .10, .032], [330, .055, .13, .031]],
    }[event];
    tones.forEach(([freq, delay, duration, volume]) => {
      const time = now + delay;
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = freq;
      envelope.gain.setValueAtTime(.0001, time);
      envelope.gain.exponentialRampToValueAtTime(volume, time + .009);
      envelope.gain.exponentialRampToValueAtTime(.0001, time + duration);
      oscillator.connect(envelope).connect(context.destination);
      oscillator.start(time);
      oscillator.stop(time + duration + .02);
    });
  } catch {
    // Audio support is optional for playing the game.
  }
}

function checkAnswer() {
  const level = levels[levelIndex];
  const draft = progress.draft;
  if (draft.slots.includes(null)) {
    save();
    render();
    return;
  }
  const correct = draft.slots.every((tile, i) => level.tiles[tile].letter === level.answer[i]);
  if (!correct) {
    feedback = translations.wrong;
    sound('wrong');
    save();
    render();
    return;
  }
  if (draft.hints === 0) progress.coins += 1;
  progress.cleared = levelIndex + 1;
  progress.draft = levels[progress.cleared] ? blank(levels[progress.cleared]) : null;
  save();
  sound('success');
  justSolved = true;
  go('result');
}

function tileSelected(index) {
  const draft = progress.draft;
  if (chooseSlot || !isIndex(index, levels[levelIndex].tiles.length) ||
      draft.slots.includes(index) || draft.removed.includes(index)) return;
  const empty = draft.slots.indexOf(null);
  if (empty < 0) return;
  draft.slots[empty] = index;
  feedback = '';
  sound('tile');
  checkAnswer();
}

function clearSlot(slot) {
  const draft = progress.draft;
  if (draft.fixed.includes(slot) || !isIndex(slot, draft.slots.length) || draft.slots[slot] === null) return;
  draft.slots[slot] = null;
  feedback = '';
  sound('back');
  save();
  render();
}

function charge(cost) {
  if (progress.coins >= cost) return true;
  feedback = translations.noCoins;
  render();
  return false;
}

function revealLetter(slot) {
  const level = levels[levelIndex];
  const draft = progress.draft;
  if (!isIndex(slot, level.answer.length) || draft.fixed.includes(slot) || !charge(2)) return;
  const letter = level.answer[slot];
  const current = draft.slots[slot];
  if (level.tiles[current]?.letter !== letter) {
    let source = level.tiles.findIndex((tile, i) => tile.letter === letter && !draft.slots.includes(i));
    if (source < 0) {
      const position = draft.slots.findIndex((i, j) => level.tiles[i]?.letter === letter && !draft.fixed.includes(j));
      if (position < 0) return;
      source = draft.slots[position];
      draft.slots[position] = null;
    }
    draft.slots[slot] = source;
  }
  progress.coins -= 2;
  draft.hints += 1;
  draft.fixed.push(slot);
  chooseSlot = false;
  feedback = '';
  sound('coin');
  checkAnswer();
}

function removeLetters() {
  const draft = progress.draft;
  const remaining = levels[levelIndex].tiles
    .flatMap((tile, i) => tile.extra && !draft.removed.includes(i) ? [i] : []).slice(0, 2);
  if (remaining.length < 2 || !charge(1)) return;
  progress.coins -= 1;
  draft.hints += 1;
  draft.removed.push(...remaining);
  draft.slots = draft.slots.map(tile => remaining.includes(tile) ? null : tile);
  feedback = '';
  sound('coin');
  save();
  render();
}

const actions = {
  home: () => { chooseSlot = false; go('home'); },
  continue: () => progress.cleared === levels.length ? go('levels') : openLevel(progress.cleared),
  levels: () => { chooseSlot = false; go('levels'); },
  'open-level': control => openLevel(Number(control.dataset.level)),
  rules: () => modal(translations.rules, `<p>${translations.instruction}</p><p>${translations.returnLetter}</p>`),
  settings,
  'toggle-sound': () => { progress.sound = !progress.sound; save(); if (progress.sound) sound('tile'); settings(); },
  close: () => dialog.close(),
  zoom: () => { gallery.zoom = gallery.index; zoom(); },
  image: control => { gallery.index = Number(control.dataset.image); render(); },
  'zoom-image': control => { gallery.zoom = Number(control.dataset.image); zoom(); },
  slot: control => {
    const slot = Number(control.dataset.slot);
    if (chooseSlot) revealLetter(slot);
    else clearSlot(slot);
  },
  tile: control => tileSelected(Number(control.dataset.tile)),
  'hint-reveal': () => { if (charge(2)) { chooseSlot = true; feedback = ''; render(); } },
  'hint-remove': removeLetters,
  cancel: () => { chooseSlot = false; feedback = ''; render(); },
};

document.addEventListener('click', event => {
  const control = event.target.closest('button[data-action]');
  if (control && !control.disabled) actions[control.dataset.action]?.(control);
});

dialog.addEventListener('close', () => {
  if (gallery.zoom !== null) {
    gallery.index = gallery.zoom;
    gallery.zoom = null;
    render();
    screen.querySelector('[data-action="zoom"]')?.focus({preventScroll: true});
  }
});

window.addEventListener('keydown', event => {
  if (dialog.open || view !== 'play' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (event.key === 'Escape' && chooseSlot) {
    actions.cancel();
    return;
  }
  if (chooseSlot) return;
  if (event.key === 'Backspace') {
    const slot = progress.draft.slots.findLastIndex((tile, i) => tile !== null && !progress.draft.fixed.includes(i));
    if (slot >= 0) {
      event.preventDefault();
      clearSlot(slot);
    }
    return;
  }
  if (event.key.length !== 1) return;
  const letter = event.key.toUpperCase();
  const index = levels[levelIndex].tiles.findIndex((tile, i) =>
    tile.letter === letter && !progress.draft.slots.includes(i) && !progress.draft.removed.includes(i));
  if (index >= 0) {
    event.preventDefault();
    tileSelected(index);
  }
});

render();
