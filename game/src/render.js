// Tumbleworks renderer — paints the world on a canvas: a warm paper sky, a dot grid,
// chunky colourful bodies with material details, coils for springs, sagging ropes,
// explosion sparks and a title screen over a live scene. Pure drawing; the simulation
// never reads anything here, so screenshots are exact renders of the game's own state.
import { WORLD_HEIGHT, WORLD_WIDTH } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    scale = Math.min(canvas.width / WORLD_WIDTH, canvas.height / WORLD_HEIGHT);
    offsetX = (canvas.width - WORLD_WIDTH * scale) / 2;
    offsetY = (canvas.height - WORLD_HEIGHT * scale) / 2;
  }

  function toWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;
    return { x: (px - offsetX) / scale, y: (py - offsetY) / scale };
  }

  function drawBody(b) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    if (b.kind === 'circle') {
      if (b.material === 'balloon') {
        // String first, then the balloon.
        ctx.strokeStyle = '#8a6b48';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, b.r * 0.8);
        ctx.quadraticCurveTo(6, b.r + 22, -4, b.r + 44);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-7, b.r * 0.8);
        ctx.lineTo(7, b.r * 0.8);
        ctx.lineTo(0, b.r * 0.8 + 10);
        ctx.closePath();
        ctx.fillStyle = b.dark;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fillStyle = b.color;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = b.dark;
      ctx.stroke();
      if (b.material === 'wheel') {
        ctx.beginPath();
        ctx.arc(0, 0, b.r * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = '#dfe6ee';
        ctx.fill();
        ctx.strokeStyle = b.dark;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = '#dfe6ee';
        ctx.lineWidth = 3;
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * b.r * 0.45, Math.sin(a) * b.r * 0.45);
          ctx.lineTo(Math.cos(a) * b.r * 0.95, Math.sin(a) * b.r * 0.95);
          ctx.stroke();
        }
      } else {
        // Shine.
        ctx.beginPath();
        ctx.arc(-b.r * 0.35, -b.r * 0.4, b.r * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fill();
      }
      if (b.label) drawLabel(b.label, 0, 0, b.r);
    } else {
      const hw = b.w / 2;
      const hh = b.h / 2;
      roundRect(-hw, -hh, b.w, b.h, 6);
      ctx.fillStyle = b.color;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = b.dark;
      ctx.stroke();
      if (b.material === 'wood') {
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-hw + 8, 0);
        ctx.lineTo(hw - 8, 0);
        ctx.stroke();
      } else if (b.material === 'steel') {
        ctx.strokeStyle = 'rgba(0,0,0,0.25)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-hw, -hh);
        ctx.lineTo(hw, hh);
        ctx.moveTo(hw, -hh);
        ctx.lineTo(-hw, hh);
        ctx.stroke();
      } else if (b.material === 'glass') {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        roundRect(-hw + 5, -hh + 5, b.w - 10, 10, 4);
        ctx.fill();
      }
      if (b.label) drawLabel(b.label, 0, 0, Math.min(b.w, b.h) / 2);
    }
    ctx.restore();
  }

  function drawLabel(text, x, y, size) {
    ctx.fillStyle = 'rgba(20,33,61,0.85)';
    ctx.font = `bold ${Math.max(11, Math.min(20, size * 0.42))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawSpring(s) {
    const a = s.a;
    const b = s.b;
    const ax = a ? a.x + s.alx * Math.cos(a.angle) - s.aly * Math.sin(a.angle) : s.wx;
    const ay = a ? a.y + s.alx * Math.sin(a.angle) + s.aly * Math.cos(a.angle) : s.wy;
    const bx = b ? b.x + s.blx * Math.cos(b.angle) - s.bly * Math.sin(b.angle) : s.wx2;
    const by = b ? b.y + s.blx * Math.sin(b.angle) + s.bly * Math.cos(b.angle) : s.wy2;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const nx = -dy / len;
    const ny = dx / len;
    const coils = 7;
    ctx.strokeStyle = '#5c6b85';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    for (let i = 1; i < coils; i++) {
      const t = i / coils;
      const off = (i % 2 === 0 ? -1 : 1) * 7;
      ctx.lineTo(ax + dx * t + nx * off, ay + dy * t + ny * off);
    }
    ctx.lineTo(bx, by);
    ctx.stroke();
  }

  function drawRope(r) {
    const a = r.a;
    const ax = a.x + r.alx * Math.cos(a.angle) - r.aly * Math.sin(a.angle);
    const ay = a.y + r.alx * Math.sin(a.angle) + r.aly * Math.cos(a.angle);
    const bx = r.b ? r.b.x + r.blx * Math.cos(r.b.angle) - r.bly * Math.sin(r.b.angle) : r.wx;
    const by = r.b ? r.b.y + r.blx * Math.sin(r.b.angle) + r.bly * Math.cos(r.b.angle) : r.wy;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2 + 14;
    ctx.strokeStyle = '#7a5c38';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(mx, my, bx, by);
    ctx.stroke();
    // The pin that holds a rope to the world.
    if (!r.b) {
      ctx.beginPath();
      ctx.arc(r.wx, r.wy, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#3a3f4a';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawParticles(world) {
    for (const p of world.particles) {
      if (p.color === 'ring') {
        const t = 1 - p.life / 0.45;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * t + 8, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255,123,47,${0.9 * (1 - t)})`;
        ctx.lineWidth = 5 * (1 - t) + 1;
        ctx.stroke();
        continue;
      }
      ctx.globalAlpha = Math.max(0, p.life * 2);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function draw(world, screen, preview, hover) {
    resize();
    const w = canvas.width;
    const h = canvas.height;
    // Sky.
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#fdf3d8');
    sky.addColorStop(0.6, '#e8f3f8');
    sky.addColorStop(1, '#d7e9f5');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    // Screen shake: a deterministic wobble from the world's clock, never Math.random.
    const shake = world.shake ?? 0;
    const shX = shake > 0 ? Math.sin(world.time * 91) * shake * 9 : 0;
    const shY = shake > 0 ? Math.cos(world.time * 113) * shake * 9 : 0;
    ctx.save();
    ctx.translate(offsetX + shX * scale, offsetY + shY * scale);
    ctx.scale(scale, scale);
    // Dot grid.
    ctx.fillStyle = 'rgba(90,110,140,0.13)';
    for (let x = 32; x < WORLD_WIDTH; x += 64) {
      for (let y = 32; y < WORLD_HEIGHT; y += 64) {
        ctx.fillRect(x, y, 3, 3);
      }
    }
    // Room walls: drawn as chunky beams over the static bodies.
    ctx.fillStyle = '#8a6b48';
    ctx.fillRect(0, WORLD_HEIGHT - 12, WORLD_WIDTH, 12);
    ctx.fillStyle = '#a9763f';
    ctx.fillRect(0, WORLD_HEIGHT - 12, WORLD_WIDTH, 4);
    for (const s of world.springs) drawSpring(s);
    for (const r of world.ropes) drawRope(r);
    for (const b of world.bodies) {
      if (b.static && b.y > WORLD_HEIGHT) continue; // the floor beam is drawn above
      drawBody(b);
    }
    for (const p of world.pins) {
      ctx.beginPath();
      ctx.arc(p.wx, p.wy, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#ef476f';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    drawParticles(world);
    // Ghost preview while placing a part.
    if (preview) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.translate(preview.x, preview.y);
      ctx.rotate(preview.angle ?? 0);
      if (preview.kind === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, preview.r, 0, Math.PI * 2);
      } else {
        roundRect(-preview.w / 2, -preview.h / 2, preview.w, preview.h, 6);
      }
      ctx.fillStyle = '#4cc9f0';
      ctx.fill();
      ctx.strokeStyle = '#14213d';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
    if (hover && !hover.static) {
      ctx.save();
      ctx.translate(hover.x, hover.y);
      ctx.rotate(hover.angle);
      ctx.strokeStyle = '#14213d';
      ctx.setLineDash([8, 5]);
      ctx.lineWidth = 2.5;
      if (hover.kind === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, hover.r + 5, 0, Math.PI * 2);
      } else {
        roundRect(-hover.w / 2 - 5, -hover.h / 2 - 5, hover.w + 10, hover.h + 10, 8);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Screens.
    if (screen === SCREEN_TITLE) {
      ctx.fillStyle = 'rgba(20,33,61,0.55)';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = `900 ${Math.round(w * 0.055)}px system-ui, sans-serif`;
      ctx.fillText('TUMBLEWORKS', cx, cy - 60);
      ctx.font = `${Math.round(w * 0.016)}px system-ui, sans-serif`;
      ctx.fillStyle = '#ffd23f';
      ctx.fillText('a physics sandbox — build it, break it, launch it', cx, cy - 18);
      ctx.fillStyle = '#fff';
      ctx.font = `${Math.round(w * 0.015)}px system-ui, sans-serif`;
      ctx.fillText('Click a tool, drop parts, drag them around, then blow it all up.', cx, cy + 28);
      ctx.fillText('Click or press Space to play', cx, cy + 62);
    } else if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(20,33,61,0.45)';
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = `900 ${Math.round(w * 0.04)}px system-ui, sans-serif`;
      ctx.fillText('PAUSED', w / 2, h / 2);
      ctx.font = `${Math.round(w * 0.014)}px system-ui, sans-serif`;
      ctx.fillText('Space to resume', w / 2, h / 2 + 34);
    }
  }

  return { draw, resize, toWorld };
}
