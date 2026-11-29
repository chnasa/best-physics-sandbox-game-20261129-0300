// Tumbleworks physics engine — a small original rigid-body engine, no libraries.
// Bodies are circles and boxes (oriented). Collisions use SAT with sequential impulses
// (normal + Coulomb friction, Baumgarte bias), constraints (springs, ropes, pins and the
// mouse grab) are solved position-based over several iterations, and resting bodies fall
// asleep so towers stand still instead of jittering. Everything is deterministic: fixed
// steps, a seeded RNG, no Math.random, no Date.now inside the simulation.
import { GRAVITY, MATERIALS, MAX_BODIES, SLEEP_FRAMES, SLEEP_SPEED, SOLVER_ITERATIONS, WORLD_HEIGHT, WORLD_WIDTH } from './config.js';

let nextId = 1;

function massProps(kind, w, h, r, density) {
  const area = kind === 'circle' ? Math.PI * r * r : w * h;
  const mass = Math.max(0.05, area * density);
  const inertia = kind === 'circle' ? (mass * r * r) / 2 : (mass * (w * w + h * h)) / 12;
  return { mass, inertia };
}

export function makeCircle(x, y, r, material = 'wood', opts = {}) {
  const mat = MATERIALS[material] ?? MATERIALS.wood;
  const { mass, inertia } = massProps('circle', 0, 0, r, opts.density ?? mat.density);
  return {
    id: nextId++, kind: 'circle', x, y, vx: 0, vy: 0, angle: 0, angVel: 0,
    r, w: r * 2, h: r * 2, mass, invMass: opts.static ? 0 : 1 / mass,
    inertia, invInertia: opts.static ? 0 : 1 / inertia,
    restitution: opts.restitution ?? mat.restitution, friction: opts.friction ?? mat.friction,
    gravityScale: opts.gravityScale ?? (material === 'balloon' ? -0.55 : 1),
    drag: opts.drag ?? (material === 'balloon' ? 0.9 : 0.02),
    material, color: opts.color ?? mat.color, dark: opts.dark ?? mat.dark,
    label: opts.label ?? '', motor: !!opts.motor, static: !!opts.static,
    driveBody: !!opts.driveBody,
    sleeping: false, sleepTime: 0,
  };
}

export function makeBox(x, y, w, h, angle = 0, material = 'wood', opts = {}) {
  const mat = MATERIALS[material] ?? MATERIALS.wood;
  const { mass, inertia } = massProps('box', w, h, 0, opts.density ?? mat.density);
  return {
    id: nextId++, kind: 'box', x, y, vx: 0, vy: 0, angle, angVel: 0,
    w, h, r: Math.hypot(w, h) / 2, mass, invMass: opts.static ? 0 : 1 / mass,
    inertia, invInertia: opts.static ? 0 : 1 / inertia,
    restitution: opts.restitution ?? mat.restitution, friction: opts.friction ?? mat.friction,
    gravityScale: opts.gravityScale ?? 1, drag: opts.drag ?? 0.02,
    material, color: opts.color ?? mat.color, dark: opts.dark ?? mat.dark,
    label: opts.label ?? '', motor: !!opts.motor, static: !!opts.static,
    driveBody: !!opts.driveBody,
    sleeping: false, sleepTime: 0,
  };
}

export function makeStaticBox(x, y, w, h, angle = 0, material = 'wood', opts = {}) {
  return makeBox(x, y, w, h, angle, material, { ...opts, static: true });
}

function wake(body) {
  if (body.sleeping) {
    body.sleeping = false;
    body.sleepTime = 0;
  }
}

export function applyImpulse(body, ix, iy, px, py) {
  if (body.invMass === 0) return;
  // A zero (or near-zero) impulse must not wake a sleeping body: the solver calls
  // this for every resting contact every step, and waking on it means nothing
  // ever stays asleep.
  if (Math.abs(ix) + Math.abs(iy) > 1e-9) wake(body);
  body.vx += ix * body.invMass;
  body.vy += iy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.angVel += body.invInertia * (rx * iy - ry * ix);
}

function pointVelocity(body, px, py) {
  const rx = px - body.x;
  const ry = py - body.y;
  return { vx: body.vx - body.angVel * ry, vy: body.vy + body.angVel * rx };
}

// ---- collision detection ----

function boxVertices(b) {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  const hw = b.w / 2;
  const hh = b.h / 2;
  const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return corners.map(([lx, ly]) => ({ x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c }));
}

function boxAxes(b) {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  return [{ x: c, y: s }, { x: -s, y: c }];
}

function projectBox(b, axis) {
  const verts = boxVertices(b);
  let min = Infinity;
  let max = -Infinity;
  for (const v of verts) {
    const d = v.x * axis.x + v.y * axis.y;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function pointInBox(p, b) {
  const c = Math.cos(-b.angle);
  const s = Math.sin(-b.angle);
  const dx = p.x - b.x;
  const dy = p.y - b.y;
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2;
}

function supportPoint(b, nx, ny) {
  const verts = boxVertices(b);
  let best = verts[0];
  let bestD = -Infinity;
  for (const v of verts) {
    const d = v.x * nx + v.y * ny;
    if (d > bestD) {
      bestD = d;
      best = v;
    }
  }
  return best;
}

// A contact: a pushes b apart along (nx, ny), meeting at (px, py), sunk `pen` deep.
function contact(a, b, nx, ny, px, py, pen) {
  return { a, b, nx, ny, px, py, pen, vn0: 0, jn: 0 };
}

function collideCircleCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = a.r + b.r;
  // Speculative contact: shapes within half a pixel count as touching, so a
  // stack that falls as one unit still gets contacts before it gains speed.
  if (dist > min + 0.5 || dist === 0) return null;
  const nx = dx / dist;
  const ny = dy / dist;
  return contact(a, b, nx, ny, a.x + nx * a.r, a.y + ny * a.r, Math.max(0, min - dist));
}

function collideCircleBox(circle, box) {
  const c = Math.cos(-box.angle);
  const s = Math.sin(-box.angle);
  const dx = circle.x - box.x;
  const dy = circle.y - box.y;
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  const hw = box.w / 2;
  const hh = box.h / 2;
  const qx = Math.max(-hw, Math.min(hw, lx));
  const qy = Math.max(-hh, Math.min(hh, ly));
  const inside = lx >= -hw && lx <= hw && ly >= -hh && ly <= hh;
  let nx;
  let ny;
  let pen;
  let px;
  let py;
  if (inside) {
    // Circle centre is inside the box: push out along the nearest face.
    const dxFace = hw - Math.abs(lx);
    const dyFace = hh - Math.abs(ly);
    const cb = Math.cos(box.angle);
    const sb = Math.sin(box.angle);
    if (dxFace < dyFace) {
      const sign = lx >= 0 ? 1 : -1;
      nx = sign * cb;
      ny = sign * sb;
      pen = dxFace + circle.r;
      px = box.x + sign * hw * cb;
      py = box.y + sign * hw * sb;
    } else {
      const sign = ly >= 0 ? 1 : -1;
      nx = -sign * sb;
      ny = sign * cb;
      pen = dyFace + circle.r;
      px = box.x - sign * hh * sb;
      py = box.y + sign * hh * cb;
    }
  } else {
    const ddx = lx - qx;
    const ddy = ly - qy;
    const dist = Math.hypot(ddx, ddy);
    if (dist > circle.r + 0.5 || dist === 0) return null;
    const cb = Math.cos(box.angle);
    const sb = Math.sin(box.angle);
    nx = (ddx * cb - ddy * sb) / dist;
    ny = (ddx * sb + ddy * cb) / dist;
    pen = Math.max(0, circle.r - dist);
    px = box.x + qx * cb - qy * sb;
    py = box.y + qx * sb + qy * cb;
  }
  // Normal must point from circle to box.
  const toBoxX = box.x - circle.x;
  const toBoxY = box.y - circle.y;
  if (nx * toBoxX + ny * toBoxY < 0) {
    nx = -nx;
    ny = -ny;
  }
  return contact(circle, box, nx, ny, px, py, pen);
}

function collideBoxBox(a, b) {
  const axes = [...boxAxes(a), ...boxAxes(b)];
  let minOverlap = Infinity;
  let minAxis = null;
  for (const axis of axes) {
    const pa = projectBox(a, axis);
    const pb = projectBox(b, axis);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    // Speculative contact: a gap of up to half a pixel still counts as touching.
    if (overlap <= -0.5) return [];
    if (overlap < minOverlap) {
      minOverlap = overlap;
      minAxis = axis;
    }
  }
  minOverlap = Math.max(0, minOverlap);
  // Normal points from a to b.
  let nx = minAxis.x;
  let ny = minAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const contacts = [];
  const supBneg = supportPoint(b, -nx, -ny); // b's face nearest a
  const supApos = supportPoint(a, nx, ny); // a's face nearest b
  for (const v of boxVertices(a)) {
    if (!pointInBox(v, b)) continue;
    // How far v has sunk past b's near face, along the normal.
    const pen = (v.x * nx + v.y * ny) - (supBneg.x * nx + supBneg.y * ny);
    if (pen > -0.25) contacts.push(contact(a, b, nx, ny, v.x, v.y, Math.max(0, pen)));
  }
  for (const v of boxVertices(b)) {
    if (!pointInBox(v, a)) continue;
    // How far v has sunk past a's far face, along the normal.
    const pen = (supApos.x * nx + supApos.y * ny) - (v.x * nx + v.y * ny);
    if (pen > -0.25) contacts.push(contact(a, b, nx, ny, v.x, v.y, Math.max(0, pen)));
  }
  if (contacts.length === 0) {
    // Face to face with no vertex inside (rare): use the support midpoint.
    const mx = (supApos.x + supBneg.x) / 2;
    const my = (supApos.y + supBneg.y) / 2;
    contacts.push(contact(a, b, nx, ny, mx, my, minOverlap));
  }
  // Face-to-face boxes list the same corner twice (once per box): keep the deepest
  // contact per corner, then the two deepest overall — one point cannot hold a stack.
  contacts.sort((p, q) => q.pen - p.pen);
  const kept = [];
  for (const c of contacts) {
    if (kept.some((k) => Math.hypot(k.px - c.px, k.py - c.py) < 6)) continue;
    kept.push(c);
    if (kept.length === 2) break;
  }
  return kept;
}

function collide(a, b) {
  if (a.kind === 'circle' && b.kind === 'circle') {
    const c = collideCircleCircle(a, b);
    return c ? [c] : [];
  }
  if (a.kind === 'circle' && b.kind === 'box') return collideCircleBox(a, b) ? [collideCircleBox(a, b)] : [];
  if (a.kind === 'box' && b.kind === 'circle') {
    const c = collideCircleBox(b, a);
    if (!c) return [];
    return [contact(a, b, -c.nx, -c.ny, c.px, c.py, c.pen)];
  }
  return collideBoxBox(a, b);
}

// ---- constraints (position-based, solved over the iterations) ----

function solveSpring(world, spring) {
  const a = spring.a;
  const b = spring.b;
  const ax = a ? a.x + spring.alx * Math.cos(a.angle) - spring.aly * Math.sin(a.angle) : spring.wx;
  const ay = a ? a.y + spring.alx * Math.sin(a.angle) + spring.aly * Math.cos(a.angle) : spring.wy;
  const bx = b ? b.x + spring.blx * Math.cos(b.angle) - spring.bly * Math.sin(b.angle) : spring.wx2;
  const by = b ? b.y + spring.blx * Math.sin(b.angle) + spring.bly * Math.cos(b.angle) : spring.wy2;
  let dx = bx - ax;
  let dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len === 0) return;
  dx /= len;
  dy /= len;
  const error = len - spring.rest;
  const invA = a ? a.invMass : 0;
  const invB = b ? b.invMass : 0;
  const sum = invA + invB;
  if (sum === 0) return;
  if (Math.abs(error) > 0.5) {
    if (a) wake(a);
    if (b) wake(b);
  }
  // A spring pulls toward its rest length; an axle (stiffness 1) holds it exactly.
  const corr = (error * spring.stiffness) / sum;
  if (a) {
    a.x += dx * corr * invA;
    a.y += dy * corr * invA;
  }
  if (b) {
    b.x -= dx * corr * invB;
    b.y -= dy * corr * invB;
  }
  // Damp the relative velocity along the spring so it stops bouncing forever.
  const va = a ? pointVelocity(a, ax, ay) : { vx: 0, vy: 0 };
  const vb = b ? pointVelocity(b, bx, by) : { vx: 0, vy: 0 };
  const rel = (vb.vx - va.vx) * dx + (vb.vy - va.vy) * dy;
  const damp = rel * spring.damping * 0.02;
  if (a) applyImpulse(a, dx * damp * a.mass * 0.1, dy * damp * a.mass * 0.1, ax, ay);
  if (b) applyImpulse(b, -dx * damp * b.mass * 0.1, -dy * damp * b.mass * 0.1, bx, by);
}

function solveRope(world, rope) {
  const a = rope.a;
  const b = rope.b;
  const ax = a.x + rope.alx * Math.cos(a.angle) - rope.aly * Math.sin(a.angle);
  const ay = a.y + rope.alx * Math.sin(a.angle) + rope.aly * Math.cos(a.angle);
  const bx = b ? b.x + rope.blx * Math.cos(b.angle) - rope.bly * Math.sin(b.angle) : rope.wx;
  const by = b ? b.y + rope.blx * Math.sin(b.angle) + rope.bly * Math.cos(b.angle) : rope.wy;
  let dx = bx - ax;
  let dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len <= rope.maxLen || len === 0) return;
  dx /= len;
  dy /= len;
  const error = len - rope.maxLen;
  const invA = a.invMass;
  const invB = b ? b.invMass : 0;
  const sum = invA + invB;
  if (sum === 0) return;
  if (error > 0.5) {
    wake(a);
    if (b) wake(b);
  }
  const corr = error / sum;
  a.x += dx * corr * invA;
  a.y += dy * corr * invA;
  if (b) {
    b.x -= dx * corr * invB;
    b.y -= dy * corr * invB;
  }
}

function solvePin(world, pin) {
  const body = pin.body;
  if (body.invMass === 0) return;
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const px = body.x + pin.lx * c - pin.ly * s;
  const py = body.y + pin.lx * s + pin.ly * c;
  const ex = pin.wx - px;
  const ey = pin.wy - py;
  if (Math.hypot(ex, ey) > 0.5) wake(body);
  body.x += ex * 0.5;
  body.y += ey * 0.5;
  // A little rotation so the pinned point, not just the centre, is held.
  const rx = px - body.x;
  const ry = py - body.y;
  body.angVel += body.invInertia * (rx * ey - ry * ex) * 0.02;
  body.vx *= 0.9;
  body.vy *= 0.9;
}

// ---- the step ----

export function stepPhysics(world, dt) {
  // Two half-steps per step: a stack sinks half as far per substep, so interfaces
  // stay shallow and towers stand instead of slowly shearing apart.
  stepOnce(world, dt / 2);
  stepOnce(world, dt / 2);

  // Particles and shake decay (visuals only, but stepped here so shots are exact).
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const p = world.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 900 * dt;
    if (p.life <= 0) world.particles.splice(i, 1);
  }
  world.shake = Math.max(0, (world.shake ?? 0) - dt * 3);
  world.time += dt;
  world.stepCount += 1;
}

function stepOnce(world, dt) {
  const bodies = world.bodies;
  const g = GRAVITY * (world.gravityScale ?? 1);

  // 1. Forces: gravity (per mode), motor torque, drive, drag.
  for (const b of bodies) {
    // Driving wakes a sleeping car: the motor must not be locked out by sleep.
    if (world.drive && (b.driveBody || b.motor)) wake(b);
    if (b.static || b.sleeping) continue;
    let gx = 0;
    let gy = 0;
    const mode = world.gravityMode ?? 'down';
    if (mode === 'down') gy = g * b.gravityScale;
    else if (mode === 'up') gy = -g * b.gravityScale;
    else if (mode === 'orbit') {
      const cx = WORLD_WIDTH / 2;
      const cy = WORLD_HEIGHT / 2 - 40;
      const dx = cx - b.x;
      const dy = cy - b.y;
      const d2 = Math.max(3600, dx * dx + dy * dy);
      const d = Math.sqrt(d2);
      const pull = Math.min(1400, 8000000 / d2);
      gx = (dx / d) * pull * b.gravityScale;
      gy = (dy / d) * pull * b.gravityScale;
    }
    b.vx += gx * dt;
    b.vy += gy * dt;
    if (b.motor && world.drive) {
      // A real motor: torque up to a top spin, strong enough to climb the ramp
      // instead of a gentle servo the slope can drag backwards.
      b.angVel += world.drive * 30 * dt;
      const maxSpin = 14;
      if (b.angVel > maxSpin) b.angVel = maxSpin;
      else if (b.angVel < -maxSpin) b.angVel = -maxSpin;
    }
    if (b.driveBody && world.drive) {
      // The arcade drive: the motor also pushes the car itself, so it climbs
      // ramps and launches off them instead of rolling back down. The wheels
      // still roll with it through their contact with the ground.
      b.vx += world.drive * 700 * dt;
      if (b.vx > 420) b.vx = 420;
      else if (b.vx < -420) b.vx = -420;
    }
    const drag = 1 - Math.min(0.9, b.drag * dt * 60 * 0.02 + 0.001);
    b.vx *= drag;
    b.vy *= drag;
    b.angVel *= 1 - Math.min(0.9, 0.02);
  }

  // 2. Integrate.
  for (const b of bodies) {
    if (b.static || b.sleeping) continue;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.angVel * dt;
  }

  // 3. Mouse grab: a stiff spring from the mouse to the grabbed point.
  if (world.mouse && world.mouse.body) {
    const m = world.mouse;
    const b = m.body;
    wake(b);
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    const px = b.x + m.lx * c - m.ly * s;
    const py = b.y + m.lx * s + m.ly * c;
    const k = 0.35;
    b.vx += (m.x - px) * k * 8 * dt * 60 * 0.12;
    b.vy += (m.y - py) * k * 8 * dt * 60 * 0.12;
    b.vx *= 0.86;
    b.vy *= 0.86;
    b.angVel *= 0.9;
  }

  // 4. Broadphase: cheap AABB reject, then narrowphase contacts.
  const contacts = [];
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (a.static && b.static) continue;
      if (a.sleeping && b.sleeping) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const rr = a.r + b.r;
      if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
      const found = collide(a, b);
      for (const ct of found) {
        // Record the approach speed once: restitution only pays on a real hit.
        const va = pointVelocity(ct.a, ct.px, ct.py);
        const vb = pointVelocity(ct.b, ct.px, ct.py);
        ct.vn0 = (vb.vx - va.vx) * ct.nx + (vb.vy - va.vy) * ct.ny;
        contacts.push(ct);
      }
    }
  }

  // 5. Solve: velocity impulses with friction, then constraints, several passes.
  // Alternate the contact order each pass: solving in one fixed order leans a stack
  // to one side, a little more every step, until it topples.
  for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
    const ordered = iter % 2 === 0 ? contacts : [...contacts].reverse();
    for (const ct of ordered) {
      solveContact(ct, dt, iter === 0, world);
    }
    for (const s of world.springs) solveSpring(world, s);
    for (const r of world.ropes) solveRope(world, r);
    for (const p of world.pins) solvePin(world, p);
  }

  // 6. Positional cleanup for anything still sunk, then sleep bookkeeping.
  for (const ct of contacts) {
    if (ct.pen <= 0.5) continue;
    const { a, b } = ct;
    const sum = a.invMass + b.invMass;
    if (sum === 0) continue;
    const push = (ct.pen - 0.5) * 0.6;
    a.x -= ct.nx * push * (a.invMass / sum);
    a.y -= ct.ny * push * (a.invMass / sum);
    b.x += ct.nx * push * (b.invMass / sum);
    b.y += ct.ny * push * (b.invMass / sum);
  }
  for (const b of bodies) {
    if (b.static) continue;
    // A body hung from a rope, spring or pin never sleeps: it would freeze mid-swing.
    const suspended =
      world.springs.some((s) => s.a === b || s.b === b) ||
      world.ropes.some((r) => r.a === b || r.b === b) ||
      world.pins.some((p) => p.body === b);
    if (suspended) {
      b.sleepTime = 0;
      b.sleeping = false;
      continue;
    }
    const speed2 = b.vx * b.vx + b.vy * b.vy;
    if (speed2 < SLEEP_SPEED * SLEEP_SPEED && Math.abs(b.angVel) < 0.08) {
      b.sleepTime += 1;
      if (b.sleepTime >= SLEEP_FRAMES) {
        b.sleeping = true;
        b.vx = 0;
        b.vy = 0;
        b.angVel = 0;
      }
    } else {
      b.sleepTime = 0;
      b.sleeping = false;
    }
  }

}

function solveContact(ct, dt, firstIteration, world) {
  const { a, b } = ct;
  const va = pointVelocity(a, ct.px, ct.py);
  const vb = pointVelocity(b, ct.px, ct.py);
  const rvx = vb.vx - va.vx;
  const rvy = vb.vy - va.vy;
  const vn = rvx * ct.nx + rvy * ct.ny;
  if (vn > 0) return; // separating already
  const rax = ct.px - a.x;
  const ray = ct.py - a.y;
  const rbx = ct.px - b.x;
  const rby = ct.py - b.y;
  const rnA = rax * ct.ny - ray * ct.nx;
  const rnB = rbx * ct.ny - rby * ct.nx;
  const massN = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
  if (massN === 0) return;
  // Baumgarte bias pushes deeply sunk bodies apart; restitution only on a genuine
  // impact. Resting contacts get no bias at all: it injects velocity every step and
  // a resting body never falls asleep. Position cleanup does the de-penetration.
  const bias = Math.max(0, ct.pen - 2) * 0.02 / dt;
  let target = bias;
  if (firstIteration && ct.vn0 < -80) {
    const e = (a.restitution + b.restitution) / 2;
    target = Math.max(bias, -e * ct.vn0);
  }
  let jn = (-vn + target) / massN;
  if (jn < 0) jn = 0;
  // A sleeping body woken by a real hit counts as toppled (read before the impulse wakes it).
  const wasSleeping = a.sleeping || b.sleeping;
  const jx = ct.nx * jn;
  const jy = ct.ny * jn;
  applyImpulse(a, -jx, -jy, ct.px, ct.py);
  applyImpulse(b, jx, jy, ct.px, ct.py);
  ct.jn += jn;
  if (world) {
    world.stats.mayhem += jn * 0.02;
    if (jn > 6 && wasSleeping) world.stats.knocked += 1;
  }
  // Friction: tangent impulse, capped by mu * accumulated normal impulse.
  const tx = -ct.ny;
  const ty = ct.nx;
  const va2 = pointVelocity(a, ct.px, ct.py);
  const vb2 = pointVelocity(b, ct.px, ct.py);
  const vt = (vb2.vx - va2.vx) * tx + (vb2.vy - va2.vy) * ty;
  const rtA = rax * ty - ray * tx;
  const rtB = rbx * ty - rby * tx;
  const massT = a.invMass + b.invMass + a.invInertia * rtA * rtA + b.invInertia * rtB * rtB;
  if (massT === 0) return;
  const mu = Math.sqrt(a.friction * b.friction);
  let jt = -vt / massT;
  const maxFriction = mu * ct.jn;
  if (jt > maxFriction) jt = maxFriction;
  else if (jt < -maxFriction) jt = -maxFriction;
  applyImpulse(a, -tx * jt, -ty * jt, ct.px, ct.py);
  applyImpulse(b, tx * jt, ty * jt, ct.px, ct.py);
}

// ---- explosions ----

export function explode(world, x, y, radius = 260, power = 1500) {
  // A game-feel blast: every body in range gets a velocity kick away from the
  // centre plus an extra upward pop. Heavy bodies feel it less, but a close bomb
  // still throws a car — the kick is a velocity change, not a force, so it stays
  // fair across masses and never needs a huge number to move something heavy.
  let hits = 0;
  let energy = 0;
  for (const b of world.bodies) {
    if (b.static) continue;
    const dx = b.x - x;
    const dy = b.y - y;
    const d = Math.hypot(dx, dy);
    if (d > radius + b.r) continue;
    const fall = Math.max(0, 1 - d / (radius + b.r));
    const dir = d === 0 ? { x: 0, y: -1 } : { x: dx / d, y: dy / d };
    const heavy = 10 / (10 + b.mass);
    const kick = fall * power * 0.3 * heavy;
    wake(b);
    b.vx += dir.x * kick;
    b.vy += dir.y * kick - fall * power * 0.1 * heavy;
    b.angVel += (world.rng() - 0.5) * fall * 14;
    hits += 1;
    energy += fall;
  }
  // Sparks, smoke and a shockwave ring the renderer draws.
  for (let i = 0; i < 26; i++) {
    const angle = world.rng() * Math.PI * 2;
    const speed = 120 + world.rng() * 620;
    world.particles.push({
      x, y,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 120,
      life: 0.35 + world.rng() * 0.5, size: 2 + world.rng() * 4,
      color: ['#ffd23f', '#ff7b2f', '#ff4757', '#fff3b0'][Math.floor(world.rng() * 4)],
    });
  }
  world.particles.push({ x, y, vx: 0, vy: 0, life: 0.45, size: radius, color: 'ring' });
  world.shake = Math.min(1, (world.shake ?? 0) + 0.9);
  world.stats.bombs = (world.stats.bombs ?? 0) + 1;
  world.stats.mayhem += energy * 25;
  return { hits, energy };
}

export function addBody(world, body) {
  if (world.bodies.length >= MAX_BODIES) return null;
  world.bodies.push(body);
  return body;
}

export function removeBody(world, body) {
  world.springs = world.springs.filter((s) => s.a !== body && s.b !== body);
  world.ropes = world.ropes.filter((r) => r.a !== body && r.b !== body);
  world.pins = world.pins.filter((p) => p.body !== body);
  if (world.mouse && world.mouse.body === body) world.mouse.body = null;
  const i = world.bodies.indexOf(body);
  if (i >= 0) world.bodies.splice(i, 1);
}
