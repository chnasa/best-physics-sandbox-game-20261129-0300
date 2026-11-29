// Tumbleworks boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. Screens: title (a live scene behind the title), play, paused.
//
// ?seed=N fixes the preset randomness. ?shot=start|collapse|flight|domino (with
// &seed=N) stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { clearDynamic, createWorld, runPreset } from './world.js';
import { stepPhysics } from './physics.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, createRenderer } from './render.js';
import { stageShot } from './shots.js';
import { createSound } from './sound.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;
const GRAVITY_MODES = ['down', 'up', 'zero', 'orbit'];
const GRAVITY_LABELS = { down: 'Down', up: 'Up', zero: 'Zero-G', orbit: 'Orbit' };

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const stats = document.getElementById('stats');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const sound = createSound();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off: the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, null, null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, world, (x, y) => renderer.toWorld(x, y), {
    onSound: (name) => sound.play(name),
    onToolChange: (tool) => {
      document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
      announce(`Tool: ${tool}.`);
    },
    onGravityCycle: () => cycleGravity(),
    onClear: () => clearAll(),
    onMute: (muted) => {
      sound.setMuted(muted);
      document.getElementById('soundBtn').textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
    },
  });
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let fps = 60;
  let lastThud = 0;
  let lastMayhem = 0;
  let lastStats = 0;

  // The toolbar: tool buttons, preset buttons, gravity, and the rest.
  document.querySelectorAll('[data-tool]').forEach((button) => {
    button.addEventListener('click', () => input.setTool(button.dataset.tool));
  });
  document.querySelectorAll('[data-preset]').forEach((button) => {
    button.addEventListener('click', () => {
      runPreset(world, button.dataset.preset);
      sound.play('pop');
      announce(`${button.textContent} scene built.`);
      if (screen === SCREEN_TITLE) screen = SCREEN_PLAY;
    });
  });
  document.getElementById('pauseBtn').addEventListener('click', () => togglePause());
  document.getElementById('clearBtn').addEventListener('click', () => clearAll());
  document.getElementById('soundBtn').addEventListener('click', () => {
    sound.setMuted(!sound.muted);
    document.getElementById('soundBtn').textContent = sound.muted ? '🔇 Sound off' : '🔊 Sound on';
  });
  const gravitySelect = document.getElementById('gravityMode');
  gravitySelect.addEventListener('change', () => {
    world.gravityMode = gravitySelect.value;
    announce(`Gravity: ${GRAVITY_LABELS[world.gravityMode]}.`);
  });
  const gravityRange = document.getElementById('gravityScale');
  gravityRange.addEventListener('input', () => {
    world.gravityScale = Number(gravityRange.value);
    document.getElementById('gravityValue').textContent = `${world.gravityScale.toFixed(1)}×`;
  });
  // Hold-to-drive buttons for the car (keyboard arrows work too).
  for (const [id, dir] of [['driveLeft', -1], ['driveRight', 1]]) {
    const button = document.getElementById(id);
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      input.state.drive = dir;
    });
    const release = () => {
      if (input.state.drive === dir) input.state.drive = 0;
    };
    button.addEventListener('pointerup', release);
    button.addEventListener('pointerleave', release);
  }

  function cycleGravity() {
    const next = GRAVITY_MODES[(GRAVITY_MODES.indexOf(world.gravityMode) + 1) % GRAVITY_MODES.length];
    world.gravityMode = next;
    gravitySelect.value = next;
    announce(`Gravity: ${GRAVITY_LABELS[next]}.`);
  }

  function clearAll() {
    clearDynamic(world);
    announce('Cleared.');
  }

  function togglePause() {
    if (screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    runPreset(world, 'tower');
    screen = SCREEN_PLAY;
    announce('Playing. Drag parts, build something, blow it up.');
  }

  function step() {
    world.drive = input.state.drive;
    stepPhysics(world, STEP);
    // A hard hit thuds (throttled): the mayhem counter is the judge of that.
    const delta = world.stats.mayhem - lastMayhem;
    lastMayhem = world.stats.mayhem;
    const now = performance.now();
    if (delta > 3 && now - lastThud > 140) {
      sound.play('thud');
      lastThud = now;
    }
    if (world.stats.mayhem > best) {
      best = Math.floor(world.stats.mayhem);
      saveBest(best);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    fps = fps * 0.95 + (dt > 0 ? 1 / dt : 60) * 0.05;
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) {
      startGame();
    } else if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) togglePause();
    }
    if (screen === SCREEN_TITLE) {
      // The title scene idles: parts settle behind the title.
      stepPhysics(world, STEP);
    } else if (screen === SCREEN_PLAY) {
      accumulator += dt;
      let n = 0;
      while (accumulator >= STEP && n < 5) {
        step();
        accumulator -= STEP;
        n += 1;
      }
      if (n === 5) accumulator = 0;
    }
    renderer.draw(world, screen, input.state.preview, input.state.hover);
    if (now - lastStats > 250) {
      lastStats = now;
      const parts = world.bodies.filter((b) => !b.static).length;
      stats.textContent = `Parts ${parts} · Mayhem ${Math.floor(world.stats.mayhem)} · Toppled ${world.stats.knocked} · Best ${best} · ${Math.round(fps)} fps · Gravity ${world.gravityScale.toFixed(1)}× ${GRAVITY_LABELS[world.gravityMode]}`;
    }
  }

  // Leaving the tab pauses a running game rather than letting it run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A first scene behind the title, so the game never opens on an empty room.
  runPreset(world, 'tower');
  document.querySelector('[data-tool="grab"]').classList.add('active');
  announce('Tumbleworks. Click or press Space to play.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
