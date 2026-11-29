// Tumbleworks input — mouse and keyboard for the sandbox. One tool at a time:
// grab (drag bodies with a spring), spawn tools (ball, bouncy, box, crate, ice,
// wheel, balloon, plank — drag to size), spring and rope (click two bodies, or a
// body and empty space for a world anchor), pin, bomb and delete. Keyboard: Space
// pause/confirm, G gravity, C clear, 1-0 tools, arrows drive the car, M mute.
import { explode, removeBody } from './physics.js';
import { spawn } from './world.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

export const TOOLS = [
  'grab', 'ball', 'bouncy', 'box', 'plank', 'crate', 'ice', 'wheel', 'balloon',
  'spring', 'rope', 'pin', 'bomb', 'delete',
];

export const TOOL_KEYS = {
  Digit1: 'grab', Digit2: 'ball', Digit3: 'bouncy', Digit4: 'box', Digit5: 'plank',
  Digit6: 'crate', Digit7: 'ice', Digit8: 'wheel', Digit9: 'balloon', Digit0: 'spring',
};

function bodyAt(world, x, y, dynamicOnly = true) {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const b = world.bodies[i];
    if (dynamicOnly && b.static) continue;
    if (b.kind === 'circle') {
      if (Math.hypot(x - b.x, y - b.y) <= b.r + 4) return b;
    } else {
      const c = Math.cos(-b.angle);
      const s = Math.sin(-b.angle);
      const dx = x - b.x;
      const dy = y - b.y;
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      if (Math.abs(lx) <= b.w / 2 + 4 && Math.abs(ly) <= b.h / 2 + 4) return b;
    }
  }
  return null;
}

function localPoint(body, wx, wy) {
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  const dx = wx - body.x;
  const dy = wy - body.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

export function createInput(canvas, world, toWorld, hooks = {}) {
  const state = {
    tool: 'grab',
    mouse: { x: 0, y: 0, down: false },
    hover: null,
    preview: null,
    drive: 0,
    muted: false,
  };
  let actions = 0;
  let plankStart = null;
  let linkFirst = null; // { body, lx, ly } or { wx, wy } for spring/rope
  const keys = new Set();

  function setTool(tool) {
    if (!TOOLS.includes(tool)) return;
    state.tool = tool;
    plankStart = null;
    linkFirst = null;
    state.preview = null;
    hooks.onToolChange?.(tool);
  }

  function pos(event) {
    return toWorld(event.clientX, event.clientY);
  }

  function onPointerDown(event) {
    event.preventDefault();
    canvas.setPointerCapture?.(event.pointerId);
    const p = pos(event);
    state.mouse.x = p.x;
    state.mouse.y = p.y;
    state.mouse.down = true;
    const tool = state.tool;
    if (tool === 'grab') {
      const b = bodyAt(world, p.x, p.y);
      if (b) {
        const lp = localPoint(b, p.x, p.y);
        world.mouse = { body: b, lx: lp.x, ly: lp.y, x: p.x, y: p.y };
        hooks.onSound?.('grab');
      }
      return;
    }
    if (tool === 'bomb') {
      explode(world, p.x, p.y);
      hooks.onSound?.('boom');
      return;
    }
    if (tool === 'delete') {
      const b = bodyAt(world, p.x, p.y);
      if (b) {
        removeBody(world, b);
        hooks.onSound?.('pop');
      }
      return;
    }
    if (tool === 'pin') {
      const b = bodyAt(world, p.x, p.y);
      if (b) {
        const lp = localPoint(b, p.x, p.y);
        const existing = world.pins.findIndex((pin) => pin.body === b);
        if (existing >= 0) world.pins.splice(existing, 1);
        else world.pins.push({ body: b, lx: lp.x, ly: lp.y, wx: p.x, wy: p.y });
        hooks.onSound?.('click');
      }
      return;
    }
    if (tool === 'spring' || tool === 'rope') {
      const b = bodyAt(world, p.x, p.y, false);
      const pick = b ? { body: b, ...localPoint(b, p.x, p.y) } : { body: null, wx: p.x, wy: p.y };
      if (!linkFirst) {
        linkFirst = pick;
        hooks.onSound?.('click');
        return;
      }
      const a = linkFirst;
      const c = pick;
      if (tool === 'spring') {
        world.springs.push({
          a: a.body, alx: a.body ? a.x : 0, aly: a.body ? a.y : 0,
          wx: a.body ? 0 : a.wx, wy: a.body ? 0 : a.wy,
          b: c.body, blx: c.body ? c.x : 0, bly: c.body ? c.y : 0,
          wx2: c.body ? 0 : c.wx, wy2: c.body ? 0 : c.wy,
          rest: Math.hypot((c.body ? c.body.x : c.wx) - (a.body ? a.body.x : a.wx), (c.body ? c.body.y : c.wy) - (a.body ? a.body.y : a.wy)),
          stiffness: 0.35, damping: 0.5,
        });
      } else {
        // Rope: one end must be a body; the other end is a body or a world anchor.
        const ax = a.body ? a.body.x : a.wx;
        const ay = a.body ? a.body.y : a.wy;
        const bx = c.body ? c.body.x : c.wx;
        const by = c.body ? c.body.y : c.wy;
        const len = Math.hypot(bx - ax, by - ay);
        if (a.body && c.body) {
          world.ropes.push({ a: a.body, alx: a.x, aly: a.y, b: c.body, blx: c.x, bly: c.y, wx: 0, wy: 0, maxLen: len });
        } else if (a.body) {
          world.ropes.push({ a: a.body, alx: a.x, aly: a.y, b: null, blx: 0, bly: 0, wx: c.wx, wy: c.wy, maxLen: len });
        } else if (c.body) {
          world.ropes.push({ a: c.body, alx: c.x, aly: c.y, b: null, blx: 0, bly: 0, wx: a.wx, wy: a.wy, maxLen: len });
        }
      }
      linkFirst = null;
      hooks.onSound?.('click');
      return;
    }
    if (tool === 'plank') {
      plankStart = { x: p.x, y: p.y };
      state.preview = { kind: 'box', x: p.x, y: p.y, w: 10, h: 16, angle: 0 };
      return;
    }
    // Spawn tools: one click, one part.
    const body = spawn(world, tool, p.x, p.y);
    if (body) hooks.onSound?.('pop');
  }

  function onPointerMove(event) {
    const p = pos(event);
    state.mouse.x = p.x;
    state.mouse.y = p.y;
    if (world.mouse) {
      world.mouse.x = p.x;
      world.mouse.y = p.y;
    }
    if (plankStart) {
      const dx = p.x - plankStart.x;
      const dy = p.y - plankStart.y;
      const len = Math.max(30, Math.min(420, Math.hypot(dx, dy)));
      state.preview = {
        kind: 'box',
        x: plankStart.x + dx / 2, y: plankStart.y + dy / 2,
        w: len, h: 16, angle: Math.atan2(dy, dx),
      };
      return;
    }
    state.hover = state.tool === 'grab' || state.tool === 'delete' || state.tool === 'pin'
      ? bodyAt(world, p.x, p.y)
      : null;
  }

  function onPointerUp(event) {
    const p = pos(event);
    state.mouse.down = false;
    if (world.mouse) world.mouse = null;
    if (plankStart) {
      const dx = p.x - plankStart.x;
      const dy = p.y - plankStart.y;
      const len = Math.hypot(dx, dy);
      if (len >= 30) {
        spawn(world, 'plank', plankStart.x + dx / 2, plankStart.y + dy / 2, { len: Math.min(420, len), angle: Math.atan2(dy, dx) });
        hooks.onSound?.('pop');
      }
      plankStart = null;
      state.preview = null;
    }
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Space') {
      actions |= ACTION_CONFIRM | ACTION_PAUSE;
      event.preventDefault();
    } else if (event.code === 'KeyG') {
      hooks.onGravityCycle?.();
    } else if (event.code === 'KeyC') {
      hooks.onClear?.();
    } else if (event.code === 'KeyM') {
      state.muted = !state.muted;
      hooks.onMute?.(state.muted);
    } else if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      state.drive = -1;
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      state.drive = 1;
    } else if (TOOL_KEYS[event.code]) {
      setTool(TOOL_KEYS[event.code]);
    }
  }

  function onKeyUp(event) {
    keys.delete(event.code);
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      if (state.drive === -1) state.drive = keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0;
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      if (state.drive === 1) state.drive = keys.has('ArrowLeft') || keys.has('KeyA') ? -1 : 0;
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    state,
    setTool,
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
  };
}
