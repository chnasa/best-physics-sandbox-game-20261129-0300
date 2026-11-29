# Screenshots — how to take them

The four screenshots under `screenshots/` must be real renders of this game running in a
desktop browser (Chrome), at 1280×720. They are the pictures the judge compares, and the
first by name (`1-start.jpg`) is the cover.

## Procedure

1. From this directory, start the server:
   ```sh
   node serve.ts
   ```
2. Open desktop Chrome at http://localhost:8080 and set the window to 1280×720 (the game
   canvas is 1280×720; the page scales to the window).
3. For each shot, open the URL, wait until the scene has settled (the page sets
   `window.__shotReady = true` when it has painted twice — check it in DevTools with
   `window.__shotReady`), then take a screenshot of the viewport and save it as a JPEG
   into `screenshots/`:

   | File | URL | What it shows |
   |---|---|---|
   | `1-start.jpg` | http://localhost:8080/?shot=start&seed=1 | Title screen over a standing brick tower with two balls on top |
   | `2-collapse.jpg` | http://localhost:8080/?shot=collapse&seed=1 | The tower mid-collapse after a bomb goes off at its foot |
   | `3-flight.jpg` | http://localhost:8080/?shot=flight&seed=1 | The motor car mid-flight after driving off the ramp |
   | `4-domino.jpg` | http://localhost:8080/?shot=domino&seed=1 | A row of dominoes toppling |

4. Keep each file at or under 256 KiB (JPEG quality ~80 at 1280×720 is well under that).
   No more than 4 screenshots in `screenshots/`.

## What is staged

Each `?shot=` URL runs a deterministic scene from `game/src/shots.js` (seeded RNG, fixed
step count, no real time): the scene is built, stepped a fixed number of physics steps,
painted twice, then `window.__shotReady` is set. The same URL always produces the same
pixels (verified byte-identical across runs in the headless logic tests), so a re-take
reproduces the same shot.
