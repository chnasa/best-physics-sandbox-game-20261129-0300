# best-physics-sandbox-game-20261129-0300

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/chnasa/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/chnasa/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

Tumbleworks — a 2D physics sandbox: build towers, bridges and wrecking balls, drive a motor car off a ramp, flip gravity, and blow things up.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser (Chrome recommended). No build step, no network — the game is plain static files under `game/`.

## Play it

- **Build tools:** grab, ball, bouncy ball, box, plank (drag to size), crate, ice, wheel, balloon, spring, rope, pin, bomb, delete.
- **Scenes:** Tower, Bridge, Dominoes, Wrecking ball, Car, Pyramid, Orbit.
- **Physics:** original rigid-body engine (circles and boxes, SAT collision, sequential impulses with Coulomb friction, springs, ropes, pins, sleeping bodies, deterministic seeded RNG). Gravity: down, up, zero, or orbit around a sun.
- **Score:** Mayhem — points for toppling, launching and exploding parts; best score is kept in the browser.
- **Keys:** Space pause, G gravity, C clear, 1–0 tools, ← → drive the car, M mute.
- **Screenshots:** `shots.json` lists the four staged shots (`?shot=start`, `?shot=collapse`, `?shot=flight`, `?shot=domino`); see `SHOTS.md` for how they were taken.

## How it is built

- `main.ts` — the entry program: copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library.
- `game/index.html` + `game/src/` — the game itself: `physics.js` (the engine), `world.js` (room, spawns, presets), `render.js` (canvas renderer), `input.js` (tools and keys), `sound.js` (WebAudio synth), `shots.js` (deterministic staged scenes), `main.js` (boot and game loop), `config.js`, `random.js`.
- `vendor/makefun-game.ts` — the make.fun library, copied unchanged from the starter kit.
- `serve.ts` — a tiny static server for local play (Node standard library only).

---

Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards
