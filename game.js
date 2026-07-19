"use strict";

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const el = {
  actionPanel: document.getElementById("actionPanel"),
  timer: document.getElementById("timerReadout"),
  loop: document.getElementById("loopReadout"),
  hp: document.getElementById("hpReadout"),
  scraps: document.getElementById("scrapReadout"),
  keys: document.getElementById("keyReadout"),
  data: document.getElementById("dataReadout"),
  pause: document.getElementById("pauseButton"),
  pauseIcon: document.getElementById("pauseIcon"),
  toast: document.getElementById("toastLine"),
  mapTab: document.getElementById("mapTab"),
  blueprintTab: document.getElementById("blueprintTab"),
  resetTab: document.getElementById("resetTab"),
};

const STORAGE_KEY = "chronoLeapMobilePrototype.v1";
const NORMAL_LOOP_SECONDS = 240;
const FINAL_LOOP_SECONDS = 900;

const colors = {
  ink: "#101014",
  panel: "#17171e",
  line: "#32323c",
  paper: "#f6f0db",
  muted: "#a8a39a",
  cyan: "#22c7b8",
  amber: "#f3b23b",
  red: "#e85656",
  green: "#77c66e",
  magenta: "#c65cff",
  blue: "#5a92ff",
  purple: "#8d6aff",
  water: "#1f6f8f",
};

const districts = [
  {
    name: "Old Metro",
    handle: "Rail locks",
    tint: colors.cyan,
    boss: "Switchyard Warden",
    puzzle: "Turnstile Grid",
  },
  {
    name: "Canal Market",
    handle: "Flood lanes",
    tint: colors.green,
    boss: "Sluice Knight",
    puzzle: "Pump Relay",
  },
  {
    name: "Neon Court",
    handle: "Signal maze",
    tint: colors.magenta,
    boss: "Mirror Bailiff",
    puzzle: "Prism Cache",
  },
  {
    name: "Foundry Row",
    handle: "Heat vaults",
    tint: colors.amber,
    boss: "Furnace Marshal",
    puzzle: "Pressure Web",
  },
  {
    name: "Clocktower Spire",
    handle: "Core gate",
    tint: colors.blue,
    boss: "Prime Sentinel",
    puzzle: "Minute Lock",
  },
];

const upgradeDefs = {
  edge: {
    name: "Chrono Edge",
    short: "Strike",
    costs: [
      { scrap: 2, data: 1 },
      { scrap: 5, data: 2 },
      { scrap: 9, data: 4 },
    ],
    text: [
      "Dash hits cut harder.",
      "Dash hits arc through one extra target.",
      "Boss armor cracks on first contact.",
    ],
  },
  dash: {
    name: "Dash Lattice",
    short: "Move",
    costs: [
      { scrap: 2, data: 1 },
      { scrap: 5, data: 2 },
      { scrap: 9, data: 4 },
    ],
    text: [
      "Dash range expands.",
      "Travel shortcuts cost less time.",
      "Final route bypasses minor fights.",
    ],
  },
  shield: {
    name: "Pulse Shield",
    short: "Parry",
    costs: [
      { scrap: 2, data: 1 },
      { scrap: 5, data: 2 },
      { scrap: 9, data: 4 },
    ],
    text: [
      "Parry window lasts longer.",
      "Parry shocks adjacent water.",
      "Elite hits lose their first burst.",
    ],
  },
  echo: {
    name: "Echo Anchor",
    short: "Echo",
    costs: [
      { scrap: 3, data: 1 },
      { scrap: 6, data: 3 },
      { scrap: 10, data: 5 },
    ],
    text: [
      "Previous loop ghost appears on plates.",
      "Echo holds one hack node open.",
      "Final route opens the pressure vault.",
    ],
  },
};

const view = {
  w: 360,
  h: 420,
  dpr: 1,
};

let state = loadState();
let lastFrame = performance.now();
let panelStamp = "";
let toastUntil = 0;
let pointer = null;

function freshCleared() {
  return districts.map(() => ({
    clue: false,
    hack: false,
    combat: false,
    boss: false,
    flood: false,
    guards: false,
  }));
}

function freshState() {
  return {
    loop: 1,
    phase: "loop",
    mode: "map",
    paused: false,
    timeLeft: NORMAL_LOOP_SECONDS,
    maxHp: 6,
    hp: 6,
    scraps: 0,
    data: 0,
    district: 0,
    cleared: freshCleared(),
    intel: districts.map(() => false),
    bossKeys: districts.map(() => false),
    frequencies: districts.map(() => false),
    upgrades: { edge: 0, dash: 0, shield: 0, echo: 0 },
    lastEcho: null,
    finalProgress: 0,
    won: false,
    message: "Old Metro is awake again.",
    combat: null,
    hack: null,
  };
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || !saved.upgrades) return freshState();
    const next = freshState();
    Object.assign(next, saved);
    next.cleared = Array.isArray(saved.cleared) ? saved.cleared : freshCleared();
    next.intel = normalizeBoolArray(saved.intel);
    next.bossKeys = normalizeBoolArray(saved.bossKeys);
    next.frequencies = normalizeBoolArray(saved.frequencies);
    next.upgrades = Object.assign(next.upgrades, saved.upgrades || {});
    next.combat = null;
    next.hack = null;
    next.paused = false;
    if (next.won) next.mode = "win";
    return next;
  } catch {
    return freshState();
  }
}

function normalizeBoolArray(value) {
  return districts.map((_, i) => Boolean(Array.isArray(value) && value[i]));
}

function saveState() {
  const saved = {
    loop: state.loop,
    phase: state.phase,
    mode: state.mode,
    paused: false,
    timeLeft: state.timeLeft,
    maxHp: state.maxHp,
    hp: state.hp,
    scraps: state.scraps,
    data: state.data,
    district: state.district,
    cleared: state.cleared,
    intel: state.intel,
    bossKeys: state.bossKeys,
    frequencies: state.frequencies,
    upgrades: state.upgrades,
    lastEcho: state.lastEcho,
    finalProgress: state.finalProgress,
    won: state.won,
    message: state.message,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function dist(a, b, c, d) {
  const dx = a - c;
  const dy = b - d;
  return Math.sqrt(dx * dx + dy * dy);
}

function formatTime(total) {
  const seconds = Math.max(0, Math.ceil(total));
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function keyCount() {
  return state.bossKeys.filter(Boolean).length;
}

function freqCount() {
  return state.frequencies.filter(Boolean).length;
}

function techLevel() {
  return Object.values(state.upgrades).reduce((sum, value) => sum + value, 0);
}

function finalReady() {
  return techLevel() >= 8 && keyCount() >= 3 && freqCount() >= 3;
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  view.w = Math.max(280, rect.width);
  view.h = Math.max(280, rect.height);
  view.dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(view.w * view.dpr);
  canvas.height = Math.floor(view.h * view.dpr);
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
}

function setMode(mode) {
  if ((state.mode === "combat" || state.mode === "hack") && mode !== state.mode) {
    showToast("Encounter locked.");
    return;
  }
  state.mode = mode;
  panelStamp = "";
  saveState();
  renderPanel();
}

function showToast(message, seconds = 2.4) {
  state.message = message;
  toastUntil = performance.now() + seconds * 1000;
  el.toast.textContent = message;
  panelStamp = "";
}

function spendTime(seconds) {
  if (state.phase === "final") {
    state.timeLeft -= Math.max(1, seconds);
    return;
  }
  state.timeLeft -= Math.max(1, seconds);
}

function collapseLoop(reason) {
  const combatEcho = state.combat
    ? { district: state.district, r: state.combat.player.r, c: state.combat.player.c }
    : { district: state.district, r: 3, c: 3 };
  state.loop += 1;
  state.phase = "loop";
  state.mode = "map";
  state.paused = false;
  state.timeLeft = NORMAL_LOOP_SECONDS;
  state.hp = state.maxHp;
  state.district = 0;
  state.cleared = freshCleared();
  state.finalProgress = 0;
  state.combat = null;
  state.hack = null;
  state.lastEcho = combatEcho;
  showToast(`${reason} Loop ${String(state.loop).padStart(2, "0")} begins.`, 3);
  saveState();
  panelStamp = "";
  renderPanel();
}

function resetPrototype() {
  localStorage.removeItem(STORAGE_KEY);
  state = freshState();
  panelStamp = "";
  showToast("Timeline cleared.");
  saveState();
  renderPanel();
}

function scoutDistrict() {
  const i = state.district;
  const firstScan = !state.intel[i];
  state.intel[i] = true;
  state.cleared[i].clue = true;
  const scrapGain = firstScan ? 2 + Math.floor(i / 2) : 1;
  const dataGain = firstScan ? 1 : 0;
  state.scraps += scrapGain;
  state.data += dataGain;
  spendTime(Math.max(4, 10 - state.upgrades.dash));
  showToast(`${districts[i].name} clue banked. +${scrapGain} scrap${dataGain ? ", +1 data" : ""}.`);
  saveState();
  renderPanel();
}

function travelNext() {
  const i = state.district;
  if (i >= districts.length - 1) {
    showToast("Clocktower Spire is the last district.");
    return;
  }
  const shortcut = state.cleared[i].hack || state.intel[i];
  const cost = shortcut
    ? Math.max(3, 8 - state.upgrades.dash * 2)
    : Math.max(10, 20 - state.upgrades.dash * 2);
  spendTime(cost);
  state.district += 1;
  showToast(`${districts[state.district].name} reached. -${cost}s.`);
  saveState();
  renderPanel();
}

function startFinalRun() {
  if (!finalReady()) {
    showToast("Final run needs 8 tech levels plus 3 keys and 3 frequencies.");
    return;
  }
  state.phase = "final";
  state.mode = "map";
  state.timeLeft = FINAL_LOOP_SECONDS;
  state.hp = state.maxHp + state.upgrades.shield;
  state.district = 0;
  state.finalProgress = 0;
  state.cleared = freshCleared();
  showToast("Final sequence armed: five districts, one clean route.", 3);
  saveState();
  renderPanel();
}

function finalBypass() {
  if (state.phase !== "final") return;
  const i = state.district;
  const district = districts[i];
  const baseCost = Math.max(12, 42 - techLevel() * 3 - state.upgrades.dash * 4);
  const pressureOpen = state.upgrades.echo >= 2 || i < 3;
  if (!pressureOpen) {
    showToast("The pressure vault wants a stronger Echo Anchor.");
    return;
  }
  spendTime(baseCost);
  state.finalProgress = Math.max(state.finalProgress, i + 1);
  state.cleared[i].hack = true;
  state.cleared[i].combat = true;
  state.cleared[i].boss = true;
  showToast(`${district.name} bypassed in ${baseCost}s.`);
  if (i >= districts.length - 1) {
    state.won = true;
    state.mode = "win";
    state.paused = true;
    showToast("The loop breaks. Chrono-Leap complete.", 5);
  } else {
    state.district += 1;
  }
  saveState();
  renderPanel();
}

function startHack(kind = "district") {
  const i = state.district;
  if (state.cleared[i].hack && kind !== "vault") {
    showToast("This grid is already yours.");
    return;
  }
  const route = state.upgrades.echo >= 2 ? [0, 2, 5] : [0, 1, 3, 5];
  state.hack = {
    kind,
    district: i,
    timer: Math.max(13, 20 - i + state.upgrades.echo * 2),
    pulse: 0,
    route,
    routeIndex: 0,
    edges: [],
    drag: null,
    shake: 0,
    solved: false,
    nodes: hackNodesFor(i),
  };
  state.mode = "hack";
  showToast(districts[i].puzzle);
  saveState();
  renderPanel();
}

function hackNodesFor(i) {
  const wobble = (i % 3) * 0.025;
  return [
    { id: 0, x: 0.14, y: 0.54, label: "A" },
    { id: 1, x: 0.33, y: 0.33 + wobble, label: "B" },
    { id: 2, x: 0.36, y: 0.70 - wobble, label: "C" },
    { id: 3, x: 0.58, y: 0.42 - wobble, label: "D" },
    { id: 4, x: 0.60, y: 0.70 + wobble, label: "E" },
    { id: 5, x: 0.83, y: 0.52, label: "F" },
  ];
}

function finishHack(success) {
  const hack = state.hack;
  if (!hack) return;
  const i = hack.district;
  if (success) {
    const scrapGain = 2 + Math.floor(i / 2);
    state.scraps += scrapGain;
    state.data += 1;
    state.cleared[i].hack = true;
    state.cleared[i].guards = true;
    state.cleared[i].flood = i === 1 || i === 3 || state.upgrades.shield >= 2;
    if (i >= 2) state.frequencies[i] = true;
    spendTime(Math.max(3, 9 - state.upgrades.dash - state.upgrades.echo));
    showToast(`Hack complete. +${scrapGain} scrap, +1 data.`);
  } else {
    state.hp = Math.max(1, state.hp - 1);
    spendTime(12);
    showToast("Trace spike burned the route. -12s.");
  }
  state.hack = null;
  state.mode = "map";
  saveState();
  renderPanel();
}

function startCombat(kind = "sentinel") {
  const i = state.district;
  if (kind === "sentinel" && state.cleared[i].combat) {
    showToast("This patrol has already folded.");
    return;
  }
  if (kind === "boss" && state.cleared[i].boss) {
    showToast("Boss key is already banked.");
    return;
  }
  const difficulty = i + 1 + (kind === "boss" ? 2 : 0);
  const grid = 7;
  const enemies = [];
  const count = kind === "boss" ? 2 + Math.floor(i / 2) : 2 + Math.min(3, i);
  const seedSpots = [
    [1, 1],
    [1, 5],
    [3, 1],
    [4, 5],
    [2, 3],
  ];
  for (let n = 0; n < count; n += 1) {
    const spot = seedSpots[n % seedSpots.length];
    enemies.push({
      r: spot[0],
      c: spot[1],
      hp: kind === "boss" && n === 0 ? 5 + i + state.upgrades.shield : 2 + Math.floor(difficulty / 2),
      maxHp: kind === "boss" && n === 0 ? 5 + i + state.upgrades.shield : 2 + Math.floor(difficulty / 2),
      act: 0.7 + n * 0.25,
      stunned: state.cleared[i].guards ? 0.8 : 0,
      boss: kind === "boss" && n === 0,
    });
  }
  state.combat = {
    kind,
    district: i,
    timer: 30,
    grid,
    player: { r: 5, c: 3 },
    enemies,
    sparks: [],
    drag: null,
    parryUntil: 0,
    hitFlash: 0,
    shockClock: 0,
    echoPlate: state.lastEcho && state.upgrades.echo > 0 ? { r: 3, c: 3, pulse: 0 } : null,
  };
  state.mode = "combat";
  showToast(kind === "boss" ? districts[i].boss : "Sentinel gate");
  saveState();
  renderPanel();
}

function finishCombat(success) {
  const combat = state.combat;
  if (!combat) return;
  const i = combat.district;
  if (success) {
    if (combat.kind === "boss") {
      state.cleared[i].boss = true;
      state.bossKeys[i] = true;
      state.frequencies[i] = true;
      state.scraps += 4 + i;
      state.data += 2;
      showToast(`${districts[i].boss} defeated. Key and frequency acquired.`, 3);
    } else {
      state.cleared[i].combat = true;
      state.scraps += 2 + Math.floor(i / 2);
      state.data += 1;
      showToast("Weapon data scanned from sentinel wreckage.");
    }
  } else {
    state.hp -= combat.kind === "boss" ? 2 : 1;
    spendTime(10);
    showToast("Arena failed. Time bleeds from the loop.");
  }
  state.combat = null;
  state.mode = "map";
  if (state.hp <= 0) {
    collapseLoop("Body lost.");
    return;
  }
  saveState();
  renderPanel();
}

function buyUpgrade(key) {
  const def = upgradeDefs[key];
  const level = state.upgrades[key];
  if (!def || level >= def.costs.length) return;
  const cost = def.costs[level];
  if (state.scraps < cost.scrap || state.data < cost.data) {
    showToast("Blueprint needs more scrap or data.");
    return;
  }
  state.scraps -= cost.scrap;
  state.data -= cost.data;
  state.upgrades[key] += 1;
  if (key === "shield") {
    state.maxHp = 6 + state.upgrades.shield;
    state.hp = Math.min(state.maxHp, state.hp + 1);
  }
  showToast(`${def.name} level ${state.upgrades[key]} installed.`);
  saveState();
  renderPanel();
}

function update(dt, now) {
  if (state.paused || state.mode === "blueprint" || state.mode === "win") return;

  state.timeLeft -= dt;
  if (state.timeLeft <= 0) {
    collapseLoop(state.phase === "final" ? "Final route collapsed." : "Time ran out.");
    return;
  }

  if (state.mode === "combat") updateCombat(dt);
  if (state.mode === "hack") updateHack(dt);

  if (now > toastUntil && el.toast.textContent !== state.message) {
    el.toast.textContent = state.message;
  }
}

function updateHack(dt) {
  const hack = state.hack;
  if (!hack) return;
  hack.timer -= dt;
  hack.pulse += dt * (0.7 + state.upgrades.echo * 0.12);
  hack.shake = Math.max(0, hack.shake - dt);
  if (hack.timer <= 0) finishHack(false);
}

function updateCombat(dt) {
  const combat = state.combat;
  if (!combat) return;
  combat.timer -= dt;
  combat.parryUntil = Math.max(0, combat.parryUntil - dt);
  combat.hitFlash = Math.max(0, combat.hitFlash - dt);
  combat.shockClock += dt;
  if (combat.echoPlate) combat.echoPlate.pulse += dt;

  if (combat.timer <= 0) {
    finishCombat(false);
    return;
  }

  if (combat.shockClock > 0.72) {
    combat.shockClock = 0;
    applyWaterShock();
  }

  for (const enemy of combat.enemies) {
    enemy.stunned = Math.max(0, enemy.stunned - dt);
    enemy.act -= dt;
    if (enemy.act > 0 || enemy.stunned > 0) continue;
    enemy.act = state.cleared[combat.district].guards ? 1.15 : 0.82;
    enemyStep(enemy);
  }

  combat.enemies = combat.enemies.filter((enemy) => enemy.hp > 0);
  if (combat.enemies.length === 0) {
    finishCombat(true);
  }
}

function applyWaterShock() {
  const combat = state.combat;
  if (!combat || !state.cleared[combat.district].flood) return;
  for (const enemy of combat.enemies) {
    if ((enemy.r + enemy.c + combat.district) % 2 === 0) {
      enemy.hp -= 1 + (state.upgrades.shield >= 2 ? 1 : 0);
      enemy.stunned = 0.4;
      combat.sparks.push({ r: enemy.r, c: enemy.c, life: 0.35, color: colors.cyan });
    }
  }
}

function enemyStep(enemy) {
  const combat = state.combat;
  const target = combat.echoPlate && state.upgrades.echo > 0 ? combat.echoPlate : combat.player;
  const adjacentToPlayer =
    Math.abs(enemy.r - combat.player.r) + Math.abs(enemy.c - combat.player.c) <= 1;
  if (adjacentToPlayer) {
    if (combat.parryUntil > 0) {
      enemy.hp -= 1 + state.upgrades.edge;
      enemy.stunned = 0.65 + state.upgrades.shield * 0.15;
      combat.sparks.push({ r: enemy.r, c: enemy.c, life: 0.35, color: colors.amber });
    } else {
      state.hp -= enemy.boss ? 2 : 1;
      combat.hitFlash = 0.24;
      combat.sparks.push({ r: combat.player.r, c: combat.player.c, life: 0.35, color: colors.red });
      if (state.hp <= 0) {
        collapseLoop("Body lost.");
      }
    }
    return;
  }
  const dr = target.r - enemy.r;
  const dc = target.c - enemy.c;
  const stepR = Math.abs(dr) > Math.abs(dc) ? Math.sign(dr) : 0;
  const stepC = stepR === 0 ? Math.sign(dc) : 0;
  const nextR = clamp(enemy.r + stepR, 0, combat.grid - 1);
  const nextC = clamp(enemy.c + stepC, 0, combat.grid - 1);
  if (!combat.enemies.some((other) => other !== enemy && other.r === nextR && other.c === nextC)) {
    enemy.r = nextR;
    enemy.c = nextC;
  }
}

function handlePointerDown(event) {
  const pos = canvasPos(event);
  pointer = { x: pos.x, y: pos.y, id: event.pointerId };
  canvas.setPointerCapture(event.pointerId);
  if (state.mode === "combat" && state.combat) {
    state.combat.drag = { sx: pos.x, sy: pos.y, x: pos.x, y: pos.y };
  }
  if (state.mode === "hack" && state.hack) {
    const node = nearestHackNode(pos.x, pos.y, 34);
    if (node) state.hack.drag = { from: node.id, x: pos.x, y: pos.y };
  }
}

function handlePointerMove(event) {
  if (!pointer || pointer.id !== event.pointerId) return;
  const pos = canvasPos(event);
  if (state.mode === "combat" && state.combat && state.combat.drag) {
    state.combat.drag.x = pos.x;
    state.combat.drag.y = pos.y;
  }
  if (state.mode === "hack" && state.hack && state.hack.drag) {
    state.hack.drag.x = pos.x;
    state.hack.drag.y = pos.y;
  }
}

function handlePointerUp(event) {
  if (!pointer || pointer.id !== event.pointerId) return;
  const pos = canvasPos(event);
  pointer = null;
  if (state.mode === "combat" && state.combat && state.combat.drag) {
    releaseCombatDrag(pos.x, pos.y);
  }
  if (state.mode === "hack" && state.hack && state.hack.drag) {
    releaseHackDrag(pos.x, pos.y);
  }
}

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

function releaseCombatDrag(x, y) {
  const combat = state.combat;
  const drag = combat.drag;
  combat.drag = null;
  const dx = x - drag.sx;
  const dy = y - drag.sy;
  const length = Math.sqrt(dx * dx + dy * dy);
  if (length < 18) {
    combat.parryUntil = 0.45 + state.upgrades.shield * 0.2;
    combat.sparks.push({ r: combat.player.r, c: combat.player.c, life: 0.35, color: colors.amber });
    return;
  }
  let dr = 0;
  let dc = 0;
  if (Math.abs(dx) > Math.abs(dy)) {
    dc = Math.sign(dx);
  } else {
    dr = Math.sign(dy);
  }
  const steps = clamp(Math.round(length / 42), 1, 1 + state.upgrades.dash);
  let targetR = combat.player.r;
  let targetC = combat.player.c;
  let struck = false;
  for (let step = 0; step < steps; step += 1) {
    const nextR = clamp(targetR + dr, 0, combat.grid - 1);
    const nextC = clamp(targetC + dc, 0, combat.grid - 1);
    const enemy = combat.enemies.find((item) => item.r === nextR && item.c === nextC);
    targetR = nextR;
    targetC = nextC;
    if (enemy) {
      strikeEnemy(enemy, combat, step === 0);
      struck = true;
      if (state.upgrades.edge < 2) break;
    }
  }
  combat.player.r = targetR;
  combat.player.c = targetC;
  if (!struck) {
    combat.sparks.push({ r: targetR, c: targetC, life: 0.18, color: colors.blue });
  }
}

function strikeEnemy(enemy, combat, firstContact) {
  let damage = 1 + state.upgrades.edge;
  if (enemy.boss && firstContact && state.upgrades.edge >= 3) damage += 2;
  if (state.cleared[combat.district].flood) damage += 1;
  enemy.hp -= damage;
  enemy.stunned = 0.35 + state.upgrades.shield * 0.08;
  combat.sparks.push({ r: enemy.r, c: enemy.c, life: 0.4, color: colors.red });
}

function releaseHackDrag(x, y) {
  const hack = state.hack;
  const drag = hack.drag;
  hack.drag = null;
  const target = nearestHackNode(x, y, 44);
  if (!target || drag.from !== hack.route[hack.routeIndex]) {
    hack.shake = 0.28;
    hack.timer -= 2;
    return;
  }
  const expected = hack.route[hack.routeIndex + 1];
  if (target.id === expected) {
    hack.edges.push([drag.from, target.id]);
    hack.routeIndex += 1;
    hack.pulse = 0;
    if (hack.routeIndex >= hack.route.length - 1) {
      hack.solved = true;
      finishHack(true);
    }
  } else {
    hack.shake = 0.28;
    hack.timer -= 3;
  }
}

function nearestHackNode(x, y, radius) {
  const hack = state.hack;
  if (!hack) return null;
  let best = null;
  let bestDistance = radius;
  for (const node of hack.nodes) {
    const sx = node.x * view.w;
    const sy = node.y * view.h;
    const d = dist(x, y, sx, sy);
    if (d < bestDistance) {
      bestDistance = d;
      best = node;
    }
  }
  return best;
}

function draw() {
  ctx.clearRect(0, 0, view.w, view.h);
  drawPixelBackdrop();
  if (state.mode === "combat") drawCombat();
  else if (state.mode === "hack") drawHack();
  else if (state.mode === "blueprint") drawBlueprint();
  else if (state.mode === "win") drawWin();
  else drawCity();
}

function drawPixelBackdrop() {
  ctx.fillStyle = colors.ink;
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.fillStyle = "rgba(255,255,255,0.035)";
  const step = 18;
  for (let x = 0; x < view.w; x += step) {
    ctx.fillRect(x, 0, 1, view.h);
  }
  for (let y = 0; y < view.h; y += step) {
    ctx.fillRect(0, y, view.w, 1);
  }
}

function drawCity() {
  const positions = districtPositions();
  drawCityRoad(positions);
  for (let i = 0; i < districts.length; i += 1) {
    drawDistrictCluster(i, positions[i]);
  }
  const pos = positions[state.district];
  drawHero(pos.x, pos.y - 18, 1);
  if (state.lastEcho && state.upgrades.echo > 0) {
    const echoPos = positions[state.lastEcho.district] || positions[0];
    drawEcho(echoPos.x + 22, echoPos.y - 14, 0.7);
  }
  drawTopLabel(
    state.phase === "final" ? "FINAL RUN" : "CITY LOOP",
    districts[state.district].name,
    districts[state.district].tint,
  );
}

function districtPositions() {
  const w = view.w;
  const h = view.h;
  return [
    { x: w * 0.23, y: h * 0.36 },
    { x: w * 0.48, y: h * 0.29 },
    { x: w * 0.72, y: h * 0.42 },
    { x: w * 0.38, y: h * 0.62 },
    { x: w * 0.66, y: h * 0.70 },
  ];
}

function drawCityRoad(positions) {
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#2a2522";
  ctx.beginPath();
  positions.forEach((point, i) => {
    if (i === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = colors.amber;
  ctx.setLineDash([5, 7]);
  ctx.beginPath();
  positions.forEach((point, i) => {
    if (i === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawDistrictCluster(index, pos) {
  const district = districts[index];
  const active = index === state.district;
  const cleared = state.cleared[index];
  const key = state.bossKeys[index];
  const size = Math.max(22, Math.min(34, view.w * 0.075));
  const offsets = [
    [0, 0],
    [-0.78, 0.34],
    [0.78, 0.34],
    [0, -0.52],
  ];
  for (let i = 0; i < offsets.length; i += 1) {
    const ox = offsets[i][0] * size;
    const oy = offsets[i][1] * size;
    const color = i === 0 ? district.tint : shade(district.tint, i % 2 ? -24 : -42);
    drawIsoBlock(pos.x + ox, pos.y + oy, size, size * 0.54, color, active ? 14 : 8);
  }
  if (cleared.flood) {
    drawDiamond(pos.x, pos.y + size * 0.78, size * 1.35, size * 0.5, "rgba(31,111,143,0.68)");
  }
  if (key) {
    ctx.fillStyle = colors.amber;
    pixelRect(pos.x + size * 0.72, pos.y - size * 0.78, 14, 8);
    pixelRect(pos.x + size * 0.97, pos.y - size * 0.78, 4, 14);
  }
  ctx.fillStyle = active ? colors.paper : colors.muted;
  ctx.font = "11px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.fillText(`D${index + 1}`, pos.x, pos.y + size * 1.08);
  if (active) {
    ctx.strokeStyle = district.tint;
    ctx.lineWidth = 2;
    ctx.strokeRect(pos.x - size - 2, pos.y - size - 2, size * 2 + 4, size * 1.55 + 4);
  }
}

function drawHack() {
  const hack = state.hack;
  if (!hack) return;
  const shakeX = hack.shake > 0 ? (Math.random() - 0.5) * 8 : 0;
  ctx.save();
  ctx.translate(shakeX, 0);
  ctx.fillStyle = "#0b1112";
  ctx.fillRect(view.w * 0.06, view.h * 0.13, view.w * 0.88, view.h * 0.72);
  ctx.strokeStyle = "#263d3e";
  ctx.lineWidth = 2;
  ctx.strokeRect(view.w * 0.06, view.h * 0.13, view.w * 0.88, view.h * 0.72);

  for (let x = view.w * 0.1; x < view.w * 0.92; x += 24) {
    ctx.fillStyle = "rgba(34,199,184,0.08)";
    ctx.fillRect(x, view.h * 0.16, 2, view.h * 0.65);
  }

  for (const edge of hack.edges) {
    const from = hack.nodes.find((node) => node.id === edge[0]);
    const to = hack.nodes.find((node) => node.id === edge[1]);
    drawCable(from, to, colors.cyan, 5);
  }

  if (hack.drag) {
    const from = hack.nodes.find((node) => node.id === hack.drag.from);
    drawCable(
      from,
      { x: hack.drag.x / view.w, y: hack.drag.y / view.h },
      "rgba(246,240,219,0.55)",
      3,
    );
  }

  const routeNode = hack.route[hack.routeIndex];
  for (const node of hack.nodes) {
    const active = node.id === routeNode;
    const connected = hack.route.slice(0, hack.routeIndex + 1).includes(node.id);
    drawHackNode(node, active, connected);
  }

  drawHackPulse();
  ctx.restore();

  drawTopLabel("SWIPE HACK", districts[hack.district].puzzle, colors.cyan);
  ctx.fillStyle = colors.amber;
  ctx.font = "18px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.fillText(formatTime(hack.timer), view.w / 2, view.h * 0.92);
}

function drawCable(from, to, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(from.x * view.w, from.y * view.h);
  ctx.lineTo(to.x * view.w, to.y * view.h);
  ctx.stroke();
}

function drawHackNode(node, active, connected) {
  const x = node.x * view.w;
  const y = node.y * view.h;
  ctx.fillStyle = connected ? "#0c332f" : "#17171e";
  ctx.strokeStyle = active ? colors.amber : connected ? colors.cyan : "#49505a";
  ctx.lineWidth = active ? 4 : 2;
  pixelRect(x, y, active ? 34 : 28, active ? 34 : 28);
  ctx.strokeRect(Math.round(x - 17), Math.round(y - 17), 34, 34);
  ctx.fillStyle = active ? colors.amber : colors.paper;
  ctx.font = "13px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.fillText(node.label, x, y + 5);
}

function drawHackPulse() {
  const hack = state.hack;
  if (!hack || hack.edges.length === 0) return;
  const edge = hack.edges[Math.floor(hack.pulse * 2) % hack.edges.length];
  const from = hack.nodes.find((node) => node.id === edge[0]);
  const to = hack.nodes.find((node) => node.id === edge[1]);
  const t = (hack.pulse * 2) % 1;
  const x = lerp(from.x * view.w, to.x * view.w, t);
  const y = lerp(from.y * view.h, to.y * view.h, t);
  ctx.fillStyle = colors.paper;
  pixelRect(x, y, 8, 8);
}

function drawCombat() {
  const combat = state.combat;
  if (!combat) return;
  const layout = arenaLayout();
  drawArenaTiles(layout);

  if (combat.echoPlate) {
    const p = cellCenter(combat.echoPlate.r, combat.echoPlate.c, layout);
    drawEcho(p.x, p.y - 6, 0.7 + Math.sin(combat.echoPlate.pulse * 4) * 0.05);
  }

  for (const enemy of combat.enemies) {
    const p = cellCenter(enemy.r, enemy.c, layout);
    drawEnemy(p.x, p.y - 10, enemy);
  }
  const hero = cellCenter(combat.player.r, combat.player.c, layout);
  drawHero(hero.x, hero.y - 12, combat.hitFlash > 0 ? 1.12 : 1);

  for (const spark of combat.sparks) {
    spark.life -= 0.016;
    if (spark.life <= 0) continue;
    const p = cellCenter(spark.r, spark.c, layout);
    ctx.fillStyle = spark.color;
    pixelRect(p.x + Math.sin(spark.life * 30) * 12, p.y - 24, 10, 10);
  }
  combat.sparks = combat.sparks.filter((spark) => spark.life > 0);

  if (combat.drag) {
    ctx.strokeStyle = colors.paper;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(combat.drag.sx, combat.drag.sy);
    ctx.lineTo(combat.drag.x, combat.drag.y);
    ctx.stroke();
  }

  drawTopLabel(
    combat.kind === "boss" ? "ELITE ARENA" : "30 SEC ARENA",
    combat.kind === "boss" ? districts[combat.district].boss : "Sentinel Gate",
    districts[combat.district].tint,
  );
  ctx.fillStyle = colors.amber;
  ctx.font = "18px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.fillText(formatTime(combat.timer), view.w / 2, view.h * 0.92);
  if (combat.parryUntil > 0) {
    ctx.fillStyle = colors.amber;
    ctx.fillText("PARRY", view.w / 2, view.h * 0.84);
  }
}

function arenaLayout() {
  const tileW = Math.min(view.w / 5.6, view.h / 7.4);
  return {
    tileW,
    tileH: tileW * 0.5,
    originX: view.w / 2,
    originY: view.h * 0.22,
  };
}

function drawArenaTiles(layout) {
  const combat = state.combat;
  for (let r = 0; r < combat.grid; r += 1) {
    for (let c = 0; c < combat.grid; c += 1) {
      const p = cellCenter(r, c, layout);
      const flooded = state.cleared[combat.district].flood && (r + c + combat.district) % 2 === 0;
      const plate = combat.echoPlate && combat.echoPlate.r === r && combat.echoPlate.c === c;
      const color = flooded ? colors.water : plate ? "#3b2b55" : (r + c) % 2 ? "#282834" : "#20202a";
      drawDiamond(p.x, p.y, layout.tileW, layout.tileH, color);
      ctx.strokeStyle = "#363642";
      ctx.lineWidth = 1;
      strokeDiamond(p.x, p.y, layout.tileW, layout.tileH);
    }
  }
}

function cellCenter(r, c, layout) {
  return {
    x: layout.originX + (c - r) * (layout.tileW / 2),
    y: layout.originY + (c + r) * (layout.tileH / 2),
  };
}

function drawBlueprint() {
  ctx.fillStyle = "#101a1b";
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.strokeStyle = "rgba(34,199,184,0.16)";
  for (let x = 0; x < view.w; x += 20) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, view.h);
    ctx.stroke();
  }
  for (let y = 0; y < view.h; y += 20) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(view.w, y);
    ctx.stroke();
  }
  drawTopLabel("BLUEPRINT POCKET", `${techLevel()} tech levels`, colors.cyan);

  const nodes = [
    { key: "edge", x: 0.28, y: 0.38, color: colors.red },
    { key: "dash", x: 0.72, y: 0.38, color: colors.blue },
    { key: "shield", x: 0.28, y: 0.67, color: colors.amber },
    { key: "echo", x: 0.72, y: 0.67, color: colors.magenta },
  ];
  ctx.strokeStyle = "rgba(246,240,219,0.24)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(nodes[0].x * view.w, nodes[0].y * view.h);
  ctx.lineTo(nodes[1].x * view.w, nodes[1].y * view.h);
  ctx.lineTo(nodes[3].x * view.w, nodes[3].y * view.h);
  ctx.lineTo(nodes[2].x * view.w, nodes[2].y * view.h);
  ctx.closePath();
  ctx.stroke();
  for (const node of nodes) {
    const level = state.upgrades[node.key];
    ctx.fillStyle = "#111116";
    ctx.strokeStyle = node.color;
    ctx.lineWidth = 3;
    ctx.fillRect(node.x * view.w - 26, node.y * view.h - 26, 52, 52);
    ctx.strokeRect(node.x * view.w - 26, node.y * view.h - 26, 52, 52);
    ctx.fillStyle = node.color;
    for (let i = 0; i < 3; i += 1) {
      ctx.globalAlpha = i < level ? 1 : 0.22;
      ctx.fillRect(node.x * view.w - 18 + i * 13, node.y * view.h + 10, 9, 9);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = colors.paper;
    ctx.font = "11px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText(upgradeDefs[node.key].short.toUpperCase(), node.x * view.w, node.y * view.h - 4);
  }
}

function drawWin() {
  ctx.fillStyle = "#151018";
  ctx.fillRect(0, 0, view.w, view.h);
  const centerX = view.w / 2;
  const centerY = view.h / 2;
  for (let i = 0; i < 12; i += 1) {
    const radius = 38 + i * 14;
    ctx.strokeStyle = i % 2 ? "rgba(34,199,184,0.38)" : "rgba(243,178,59,0.34)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.rect(centerX - radius, centerY - radius * 0.62, radius * 2, radius * 1.24);
    ctx.stroke();
  }
  drawHero(centerX, centerY - 18, 1.4);
  drawTopLabel("CHRONO-LEAP", "Timeline restored", colors.amber);
  ctx.fillStyle = colors.paper;
  ctx.font = "14px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.fillText("Final run cleared", centerX, centerY + 72);
}

function drawTopLabel(kicker, title, tint) {
  ctx.fillStyle = "rgba(16,16,20,0.78)";
  ctx.fillRect(12, 12, view.w - 24, 48);
  ctx.strokeStyle = tint;
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, view.w - 24, 48);
  ctx.fillStyle = tint;
  ctx.font = "10px ui-monospace, monospace";
  ctx.textAlign = "left";
  ctx.fillText(kicker, 24, 30);
  ctx.fillStyle = colors.paper;
  ctx.font = "15px ui-monospace, monospace";
  ctx.fillText(title, 24, 49);
}

function drawIsoBlock(x, y, w, h, color, height) {
  drawDiamond(x, y, w, h, shade(color, 18));
  ctx.fillStyle = shade(color, -36);
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x, y + h / 2);
  ctx.lineTo(x, y + h / 2 + height);
  ctx.lineTo(x - w / 2, y + height);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(color, -58);
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x, y + h / 2);
  ctx.lineTo(x, y + h / 2 + height);
  ctx.lineTo(x + w / 2, y + height);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.34)";
  ctx.lineWidth = 1;
  strokeDiamond(x, y, w, h);
}

function drawDiamond(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(Math.round(x), Math.round(y - h / 2));
  ctx.lineTo(Math.round(x + w / 2), Math.round(y));
  ctx.lineTo(Math.round(x), Math.round(y + h / 2));
  ctx.lineTo(Math.round(x - w / 2), Math.round(y));
  ctx.closePath();
  ctx.fill();
}

function strokeDiamond(x, y, w, h) {
  ctx.beginPath();
  ctx.moveTo(Math.round(x), Math.round(y - h / 2));
  ctx.lineTo(Math.round(x + w / 2), Math.round(y));
  ctx.lineTo(Math.round(x), Math.round(y + h / 2));
  ctx.lineTo(Math.round(x - w / 2), Math.round(y));
  ctx.closePath();
  ctx.stroke();
}

function drawHero(x, y, scale) {
  const s = 4 * scale;
  ctx.fillStyle = colors.amber;
  pixelRect(x, y - 18 * scale, 4 * s, 4 * s);
  ctx.fillStyle = colors.paper;
  pixelRect(x, y - 10 * scale, 6 * s, 7 * s);
  ctx.fillStyle = colors.cyan;
  pixelRect(x - 6 * scale, y - 6 * scale, 3 * s, 5 * s);
  pixelRect(x + 6 * scale, y - 6 * scale, 3 * s, 5 * s);
  ctx.fillStyle = "#2b1c20";
  pixelRect(x, y + 7 * scale, 3 * s, 5 * s);
}

function drawEcho(x, y, scale) {
  ctx.globalAlpha = 0.52;
  const s = 4 * scale;
  ctx.fillStyle = colors.magenta;
  pixelRect(x, y - 18 * scale, 4 * s, 4 * s);
  ctx.fillStyle = colors.paper;
  pixelRect(x, y - 10 * scale, 6 * s, 7 * s);
  ctx.globalAlpha = 1;
}

function drawEnemy(x, y, enemy) {
  const s = enemy.boss ? 5 : 4;
  ctx.fillStyle = enemy.boss ? colors.magenta : colors.red;
  pixelRect(x, y - 18, 5 * s, 5 * s);
  ctx.fillStyle = "#251214";
  pixelRect(x, y - 8, 7 * s, 8 * s);
  ctx.fillStyle = colors.amber;
  pixelRect(x - 8, y - 18, 2 * s, 2 * s);
  pixelRect(x + 8, y - 18, 2 * s, 2 * s);
  const hpWidth = 28;
  ctx.fillStyle = "#111116";
  ctx.fillRect(x - hpWidth / 2, y + 18, hpWidth, 4);
  ctx.fillStyle = enemy.boss ? colors.magenta : colors.red;
  ctx.fillRect(x - hpWidth / 2, y + 18, hpWidth * clamp(enemy.hp / enemy.maxHp, 0, 1), 4);
}

function pixelRect(x, y, w, h) {
  ctx.fillRect(Math.round(x - w / 2), Math.round(y - h / 2), Math.round(w), Math.round(h));
}

function shade(hex, amount) {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  const r = clamp((num >> 16) + amount, 0, 255);
  const g = clamp(((num >> 8) & 0xff) + amount, 0, 255);
  const b = clamp((num & 0xff) + amount, 0, 255);
  return `rgb(${r}, ${g}, ${b})`;
}

function renderHud() {
  el.loop.textContent = String(state.loop).padStart(2, "0");
  el.timer.textContent = formatTime(state.timeLeft);
  el.hp.textContent = `${state.hp}/${state.maxHp}`;
  el.scraps.textContent = String(state.scraps);
  el.keys.textContent = `${keyCount()}/${districts.length}`;
  el.data.textContent = String(state.data);
  el.pauseIcon.textContent = state.paused ? ">" : "II";
  el.pause.setAttribute("aria-label", state.paused ? "Resume loop" : "Pause loop");
  el.mapTab.classList.toggle("active", state.mode === "map" || state.mode === "combat" || state.mode === "hack" || state.mode === "win");
  el.blueprintTab.classList.toggle("active", state.mode === "blueprint");
  if (performance.now() > toastUntil) el.toast.textContent = state.message;
}

function renderPanel() {
  const stamp = JSON.stringify({
    mode: state.mode,
    phase: state.phase,
    district: state.district,
    cleared: state.cleared,
    upgrades: state.upgrades,
    scraps: state.scraps,
    data: state.data,
    keys: state.bossKeys,
    freqs: state.frequencies,
    won: state.won,
    hp: state.hp,
  });
  if (stamp === panelStamp) return;
  panelStamp = stamp;
  if (state.mode === "blueprint") renderBlueprintPanel();
  else if (state.mode === "combat") renderCombatPanel();
  else if (state.mode === "hack") renderHackPanel();
  else if (state.mode === "win") renderWinPanel();
  else renderMapPanel();
}

function renderMapPanel() {
  const i = state.district;
  const district = districts[i];
  const cleared = state.cleared[i];
  const readyText = finalReady()
    ? "Ready"
    : `${techLevel()}/8 tech, ${keyCount()}/3 keys, ${freqCount()}/3 freq`;
  const buttons =
    state.phase === "final"
      ? `
        ${actionButton(">>", "Instant Bypass", "Crack district route", "finalBypass", "final")}
        ${actionButton("P", "Pause", "Freeze active countdown", "togglePause")}
      `
      : `
        ${actionButton("?", "Gather Clues", cleared.clue ? "Route already scanned" : "-10s, +scrap/data", "scoutDistrict", "primary", false)}
        ${actionButton("H", "Hack Systems", cleared.hack ? "Grid owned" : district.puzzle, "startHack", "primary", cleared.hack)}
        ${actionButton("X", "Fight Sentinels", cleared.combat ? "Patrol defeated" : "30-second arena", "startCombat", "", cleared.combat)}
        ${actionButton("K", "Elite Boss", cleared.boss ? "Key banked" : district.boss, "startBoss", "danger", cleared.boss)}
        ${actionButton(">", "Next District", i >= districts.length - 1 ? "End of route" : districts[i + 1].name, "travelNext", "", i >= districts.length - 1)}
        ${actionButton("*", "Start Final Run", readyText, "startFinalRun", "final", !finalReady())}
      `;

  el.actionPanel.innerHTML = `
    <div class="panel-header">
      <div class="panel-title">
        <h1>${district.name}</h1>
        <div class="meta-line">${district.handle}</div>
      </div>
      <div class="pill-row">
        ${flagPill("Clue", state.intel[i])}
        ${flagPill("Hack", cleared.hack)}
        ${flagPill("Flood", cleared.flood)}
        ${flagPill("Key", state.bossKeys[i])}
      </div>
    </div>
    <div class="button-grid">${buttons}</div>
  `;
  bindActions();
}

function renderCombatPanel() {
  const combat = state.combat;
  const enemyHp = combat.enemies.reduce((sum, enemy) => sum + Math.max(0, enemy.hp), 0);
  el.actionPanel.innerHTML = `
    <div class="panel-header">
      <div class="panel-title">
        <h2>${combat.kind === "boss" ? districts[combat.district].boss : "Sentinel Gate"}</h2>
        <div class="meta-line">${combat.enemies.length} targets, ${enemyHp} armor</div>
      </div>
      <div class="pill-row">
        ${flagPill("Flood", state.cleared[combat.district].flood)}
        ${flagPill("Echo", Boolean(combat.echoPlate))}
      </div>
    </div>
    <div class="button-grid">
      ${actionButton("P", "Parry Pulse", "Counter stance", "forceParry", "primary")}
      ${actionButton("<", "Retreat", "-10s, lose HP", "retreatCombat", "danger")}
    </div>
  `;
  bindActions();
}

function renderHackPanel() {
  const hack = state.hack;
  el.actionPanel.innerHTML = `
    <div class="panel-header">
      <div class="panel-title">
        <h2>${districts[hack.district].puzzle}</h2>
        <div class="meta-line">Trace ${formatTime(hack.timer)} / Node ${hack.routeIndex + 1}</div>
      </div>
      <div class="pill-row">
        ${flagPill("Echo", state.upgrades.echo >= 2)}
        ${flagPill("Guard Net", true, "warn")}
      </div>
    </div>
    <div class="button-grid">
      ${actionButton("Z", "Echo Hold", state.upgrades.echo >= 2 ? "Node locked" : "Upgrade locked", "echoHack", "primary", state.upgrades.echo < 2)}
      ${actionButton("<", "Abort Trace", "-12s, lose HP", "failHack", "danger")}
    </div>
  `;
  bindActions();
}

function renderBlueprintPanel() {
  const rows = Object.entries(upgradeDefs)
    .map(([key, def]) => {
      const level = state.upgrades[key];
      const maxed = level >= def.costs.length;
      const cost = maxed ? null : def.costs[level];
      const canBuy = !maxed && state.scraps >= cost.scrap && state.data >= cost.data;
      return `
        <div class="upgrade-row">
          <div>
            <h3>${def.name} ${level}/3</h3>
            <div class="upgrade-meta">${maxed ? "Maxed" : def.text[level]}</div>
          </div>
          <button class="buy-button" type="button" data-action="buy:${key}" ${canBuy ? "" : "disabled"}>
            ${maxed ? "MAX" : `${cost.scrap}S ${cost.data}D`}
          </button>
        </div>
      `;
    })
    .join("");
  el.actionPanel.innerHTML = `
    <div class="panel-header">
      <div class="panel-title">
        <h2>Blueprint Pocket</h2>
        <div class="meta-line">${state.scraps} scrap, ${state.data} data</div>
      </div>
      <div class="pill-row">
        ${flagPill("Tech", techLevel() >= 8)}
        ${flagPill("Final", finalReady())}
      </div>
    </div>
    <div class="upgrade-list">${rows}</div>
  `;
  bindActions();
}

function renderWinPanel() {
  el.actionPanel.innerHTML = `
    <div class="panel-header">
      <div class="panel-title">
        <h2>Timeline Restored</h2>
        <div class="meta-line">Loops survived: ${state.loop}</div>
      </div>
      <div class="pill-row">${flagPill("Complete", true)}</div>
    </div>
    <div class="button-grid">
      ${actionButton("R", "New Timeline", "Reset prototype", "resetPrototype", "primary")}
      ${actionButton("B", "Blueprint", "Review build", "openBlueprint")}
    </div>
  `;
  bindActions();
}

function actionButton(icon, title, subtitle, action, tone = "", disabled = false) {
  return `
    <button class="action-button ${tone}" type="button" data-action="${action}" ${disabled ? "disabled" : ""}>
      <span class="button-icon">${icon}</span>
      <span class="button-copy">
        <strong>${title}</strong>
        <span>${subtitle}</span>
      </span>
    </button>
  `;
}

function flagPill(label, active, tone = "") {
  return `<span class="pill ${active ? "ready" : tone}">${label}</span>`;
}

function bindActions() {
  el.actionPanel.querySelectorAll("[data-action]").forEach((button) => {
    button.addEventListener("click", () => runAction(button.dataset.action));
  });
}

function runAction(action) {
  if (!action) return;
  if (action.startsWith("buy:")) {
    buyUpgrade(action.split(":")[1]);
    return;
  }
  const actions = {
    scoutDistrict,
    startHack: () => startHack("district"),
    startCombat: () => startCombat("sentinel"),
    startBoss: () => startCombat("boss"),
    travelNext,
    startFinalRun,
    finalBypass,
    togglePause,
    resetPrototype,
    openBlueprint: () => setMode("blueprint"),
    forceParry: () => {
      if (state.combat) state.combat.parryUntil = 0.6 + state.upgrades.shield * 0.2;
    },
    retreatCombat: () => finishCombat(false),
    failHack: () => finishHack(false),
    echoHack: () => {
      if (state.hack && state.upgrades.echo >= 2) {
        const expected = state.hack.route[state.hack.routeIndex + 1];
        if (expected !== undefined) {
          state.hack.edges.push([state.hack.route[state.hack.routeIndex], expected]);
          state.hack.routeIndex += 1;
          if (state.hack.routeIndex >= state.hack.route.length - 1) finishHack(true);
        }
      }
    },
  };
  if (actions[action]) actions[action]();
}

function togglePause() {
  if (state.mode === "blueprint" || state.mode === "win") return;
  state.paused = !state.paused;
  showToast(state.paused ? "Time dilation engaged." : "Loop resumed.");
  saveState();
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  update(dt, now);
  renderHud();
  renderPanel();
  draw();
  requestAnimationFrame(frame);
}

window.addEventListener("resize", resizeCanvas);
canvas.addEventListener("pointerdown", handlePointerDown);
canvas.addEventListener("pointermove", handlePointerMove);
canvas.addEventListener("pointerup", handlePointerUp);
canvas.addEventListener("pointercancel", handlePointerUp);
el.pause.addEventListener("click", togglePause);
el.mapTab.addEventListener("click", () => setMode("map"));
el.blueprintTab.addEventListener("click", () => setMode("blueprint"));
el.resetTab.addEventListener("click", () => collapseLoop("Manual chrono leap."));

resizeCanvas();
renderHud();
renderPanel();
showToast(state.message);
requestAnimationFrame(frame);
