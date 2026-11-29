// Tumbleworks world — the state the engine steps, plus everything a player can build:
// spawn helpers, one-click preset scenes, the car, and the tools' effects. Pure logic,
// no DOM: the same file runs in the browser and in Node tests.
import { WORLD_HEIGHT, WORLD_WIDTH } from './config.js';
import { createRandom } from './random.js';
import { addBody, explode, makeBox, makeCircle, makeStaticBox, removeBody, stepPhysics } from './physics.js';

export function createWorld(seed = 1) {
  const world = {
    bodies: [],
    springs: [],
    ropes: [],
    pins: [],
    particles: [],
    shake: 0,
    time: 0,
    stepCount: 0,
    gravityMode: 'down',
    gravityScale: 1,
    drive: 0,
    mouse: null,
    rng: createRandom(seed),
    stats: { mayhem: 0, knocked: 0, bombs: 0, spawned: 0 },
  };
  // The room itself: floor, walls and ceiling, as static bodies.
  const T = 60;
  addBody(world, makeStaticBox(WORLD_WIDTH / 2, WORLD_HEIGHT + T / 2 - 4, WORLD_WIDTH + T * 2, T, 0, 'wood'));
  addBody(world, makeStaticBox(-T / 2 + 4, WORLD_HEIGHT / 2, T, WORLD_HEIGHT * 2, 0, 'wood'));
  addBody(world, makeStaticBox(WORLD_WIDTH + T / 2 - 4, WORLD_HEIGHT / 2, T, WORLD_HEIGHT * 2, 0, 'wood'));
  addBody(world, makeStaticBox(WORLD_WIDTH / 2, -T / 2 + 4, WORLD_WIDTH + T * 2, T, 0, 'wood'));
  return world;
}

export function clearDynamic(world) {
  for (const b of [...world.bodies]) if (!b.static) removeBody(world, b);
  world.springs = [];
  world.ropes = [];
  world.pins = [];
  world.particles = [];
  world.mouse = null;
  world.stats.spawned = 0;
}

export function spawn(world, kind, x, y, opts = {}) {
  const rng = world.rng;
  let body = null;
  const jitter = () => (rng() - 0.5) * 2;
  switch (kind) {
    case 'ball':
      body = makeCircle(x, y, 24, 'wood', { color: pick(rng, ['#ff5d73', '#ffd23f', '#4cc9f0', '#80ed99', '#b5179e']) });
      break;
    case 'bouncy':
      body = makeCircle(x, y, 22, 'rubber');
      break;
    case 'box':
      body = makeBox(x, y, 56, 56, jitter() * 0.2, 'wood');
      break;
    case 'crate':
      body = makeBox(x, y, 64, 64, 0, 'steel', { label: 'STEEL' });
      break;
    case 'ice':
      body = makeBox(x, y, 52, 52, jitter() * 0.2, 'ice');
      break;
    case 'wheel':
      body = makeCircle(x, y, 26, 'wheel');
      break;
    case 'balloon':
      body = makeCircle(x, y, 26, 'balloon', { color: pick(rng, ['#ffb03a', '#ff5d73', '#4cc9f0', '#b5179e']) });
      break;
    case 'plank':
      body = makeBox(x, y, opts.len ?? 170, 16, opts.angle ?? 0, 'wood');
      break;
    default:
      return null;
  }
  if (!body) return null;
  addBody(world, body);
  world.stats.spawned += 1;
  return body;
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

// ---- presets: one click builds a scene worth playing with ----

export function presetTower(world) {
  clearDynamic(world);
  const cx = WORLD_WIDTH / 2 - 60;
  const base = WORLD_HEIGHT - 64;
  // A brick tower: six layers of three flat blocks, touching side by side. This
  // engine holds about six layers rock solid; taller stacks wobble and shed
  // blocks on their own, so the presets stay inside what stands still until
  // the player (or a bomb) knocks it down.
  for (let row = 0; row < 6; row++) {
    const y = base - row * 26;
    for (const dx of [-58, 0, 58]) addBody(world, makeBox(cx + dx, y, 58, 26, 0, 'wood'));
  }
  // Two balls resting on the floor flanking the tower. They used to sit on the
  // top layer, but the tower's tiny settling shake rolls them off during the
  // 5 s title staging; on the floor they stay put and sleep.
  const floorY = WORLD_HEIGHT - 4;
  addBody(world, makeCircle(cx - 170, floorY - 22, 22, 'rubber'));
  addBody(world, makeCircle(cx + 180, floorY - 20, 20, 'wood', { color: '#4cc9f0' }));
}

export function presetBridge(world) {
  clearDynamic(world);
  const base = WORLD_HEIGHT - 64;
  // Two towers with a gap between them, planks laid across, balls queued to roll over.
  for (const tx of [300, 980]) {
    for (let row = 0; row < 5; row++) {
      addBody(world, makeBox(tx, base - row * 30, 90, 26, 0, 'wood'));
    }
  }
  for (let i = 0; i < 6; i++) {
    addBody(world, makeBox(390 + i * 100, base - 5 * 30 - 13, 104, 16, 0, 'wood'));
  }
  for (let i = 0; i < 4; i++) {
    addBody(world, makeCircle(120 + i * 52, base - 200 - i * 30, 22, 'rubber'));
  }
  addBody(world, makeBox(640, base - 220, 60, 60, 0.3, 'steel'));
}

export function presetDomino(world) {
  clearDynamic(world);
  const base = WORLD_HEIGHT - 64;
  const startX = 180;
  for (let i = 0; i < 18; i++) {
    const x = startX + i * 52;
    const tilt = i === 17 ? 0.5 : 0;
    addBody(world, makeBox(x, base - 42, 14, 84, tilt, 'wood', { color: i % 3 === 0 ? '#ff5d73' : i % 3 === 1 ? '#ffd23f' : '#4cc9f0' }));
  }
  // The trigger ball, perched on a little ramp.
  addBody(world, makeBox(90, base - 40, 120, 16, -0.35, 'wood'));
  addBody(world, makeCircle(70, base - 90, 22, 'rubber'));
  // A prize at the end: a stack the last domino can knock over.
  for (let row = 0; row < 3; row++) {
    for (let c = 0; c < 3 - row; c++) {
      addBody(world, makeBox(1120 + c * 44 - row * 22, base - row * 42 - 21, 40, 40, 0, 'glass'));
    }
  }
}

export function presetPendulum(world) {
  clearDynamic(world);
  const base = WORLD_HEIGHT - 64;
  // A wrecking ball on a rope, pinned to a beam, aimed at a tower.
  const anchorX = 420;
  const anchorY = 90;
  addBody(world, makeStaticBox(anchorX, 60, 340, 24, 0, 'steel'));
  const ball = makeCircle(anchorX - 160, anchorY + 136, 42, 'steel', { label: 'WRECKER' });
  addBody(world, ball);
  world.ropes.push({ a: ball, alx: 0, aly: 0, b: null, wx: anchorX, wy: anchorY, maxLen: 210 });
  ball.vx = 320; // a shove, so it swings into the tower instead of hanging still
  const cx = 880;
  for (let row = 0; row < 7; row++) {
    const y = base - row * 30;
    for (let c = 0; c < 3; c++) {
      addBody(world, makeBox(cx + (c - 1) * 60, y, 56, 26, 0, 'wood'));
    }
  }
  addBody(world, makeBox(cx, base - 7 * 30 - 20, 120, 16, 0, 'wood'));
  addBody(world, makeCircle(cx, base - 7 * 30 - 55, 20, 'rubber'));
}

export function presetCar(world) {
  clearDynamic(world);
  const base = WORLD_HEIGHT - 64;
  // A launch ramp on the left, a gap, and a landing pad on the right.
  addBody(world, makeStaticBox(240, base - 30, 420, 20, -0.28, 'wood'));
  addBody(world, makeStaticBox(1080, base - 10, 320, 20, 0, 'wood'));
  addBody(world, makeBox(1090, base - 90, 120, 16, 0, 'wood'));
  addBody(world, makeBox(1090, base - 130, 60, 60, 0.2, 'glass'));
  return buildCar(world, 300, base - 190);
}

export function buildCar(world, x, y) {
  const chassis = makeBox(x, y, 130, 34, 0, 'steel', { color: '#ef476f', dark: '#b02e4e', label: 'TUMBLE-1', driveBody: true });
  addBody(world, chassis);
  const wheels = [];
  for (const dx of [-42, 42]) {
    const wheel = makeCircle(x + dx, y + 30, 24, 'wheel', { motor: true });
    addBody(world, wheel);
    wheels.push(wheel);
    // Axle: a stiff spring from the chassis to the wheel centre, rotation left free.
    world.springs.push({
      a: chassis, alx: dx, aly: 14, b: wheel, blx: 0, bly: 0,
      rest: 8, stiffness: 1, damping: 0.4,
    });
  }
  return { chassis, wheels };
}

export function presetPyramid(world) {
  clearDynamic(world);
  const base = WORLD_HEIGHT - 64;
  const cx = WORLD_WIDTH / 2;
  for (let row = 0; row < 6; row++) {
    const count = 6 - row;
    for (let c = 0; c < count; c++) {
      const x = cx + (c - (count - 1) / 2) * 58;
      addBody(world, makeBox(x, base - row * 52 - 26, 54, 50, 0, row % 2 ? 'wood' : 'glass'));
    }
  }
  addBody(world, makeCircle(cx - 260, base - 120, 24, 'rubber'));
  addBody(world, makeCircle(cx + 260, base - 120, 24, 'rubber'));
}

export function presetOrbit(world) {
  clearDynamic(world);
  world.gravityMode = 'orbit';
  const cx = WORLD_WIDTH / 2;
  const cy = WORLD_HEIGHT / 2 - 40;
  addBody(world, makeCircle(cx, cy, 46, 'steel', { static: true, color: '#ffd23f', dark: '#d18a1d', label: 'SUN' }));
  const rng = world.rng;
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2 + rng() * 0.3;
    const dist = 150 + rng() * 170;
    const x = cx + Math.cos(angle) * dist;
    const y = cy + Math.sin(angle) * dist;
    const speed = Math.sqrt(8000000 / Math.max(3600, dist * dist) * dist) * (0.85 + rng() * 0.3);
    const body = rng() < 0.5
      ? makeCircle(x, y, 14 + rng() * 12, 'wood', { color: pick(rng, ['#ff5d73', '#4cc9f0', '#80ed99', '#ffd23f']) })
      : makeBox(x, y, 26 + rng() * 20, 26 + rng() * 20, rng() * 3, 'glass');
    body.vx = -Math.sin(angle) * speed;
    body.vy = Math.cos(angle) * speed;
    addBody(world, body);
  }
}

export const PRESETS = {
  tower: { name: 'Tower', run: presetTower },
  bridge: { name: 'Bridge', run: presetBridge },
  domino: { name: 'Domino Run', run: presetDomino },
  pendulum: { name: 'Wrecking Ball', run: presetPendulum },
  car: { name: 'Car + Ramp', run: presetCar },
  pyramid: { name: 'Pyramid', run: presetPyramid },
  orbit: { name: 'Orbit', run: presetOrbit },
};

export function runPreset(world, key) {
  const preset = PRESETS[key];
  if (!preset) return false;
  if (key !== 'orbit') world.gravityMode = 'down';
  world.gravityScale = 1;
  preset.run(world);
  return true;
}

export { explode, removeBody, stepPhysics };
