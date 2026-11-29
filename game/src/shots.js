// The screenshot scenes behind ?shot=start|collapse|flight|domino (with &seed=N).
// Each one builds a preset, then plays the real simulation forward a fixed number of
// steps with scripted inputs (a bomb, a driving car), so the frame is what a short
// game really looks like — and the same seed always gives the same frame.
// The brief's four shots, in order: a scene of built parts in motion (start), a
// structure mid-collapse (collapse), a vehicle mid-flight (flight), and a build in
// motion with the toolbar visible (domino). The toolbar is DOM, so it shows in every
// shot without the scene having to draw it.
import { STEP } from './config.js';
import { explode, stepPhysics } from './physics.js';
import { presetBridge, presetCar, presetDomino, runPreset } from './world.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

function stepN(world, n, drive = 0) {
  world.drive = drive;
  for (let i = 0; i < n; i++) stepPhysics(world, STEP);
  world.drive = 0;
}

/** Stage the named scene on `world` and return the screen to draw over it. */
export function stageShot(name, world) {
  if (name === 'collapse') {
    // A tower, then a bomb at its foot: the frame catches it mid-collapse.
    runPreset(world, 'tower');
    stepN(world, 30);
    explode(world, 580, 620, 260, 1500);
    stepN(world, 32);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'flight') {
    // The car drives up the ramp and off its end; the frame catches it mid-air,
    // wheels spinning, a few steps after it leaves the ramp.
    presetCar(world);
    const car = world.bodies.find((b) => b.label === 'TUMBLE-1');
    world.drive = 1;
    let airborne = 0;
    for (let i = 0; i < 240 && car; i++) {
      stepPhysics(world, STEP);
      if (car.x > 455) {
        airborne += 1;
        if (airborne >= 10) break;
      }
    }
    world.drive = 0;
    return { screen: SCREEN_PLAY };
  }
  if (name === 'domino') {
    // Dominoes mid-topple: the trigger ball has just hit the first one.
    presetDomino(world);
    stepN(world, 95);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'bridge') {
    presetBridge(world);
    stepN(world, 150);
    return { screen: SCREEN_PLAY };
  }
  // start: a calm, pretty scene under the title screen.
  runPreset(world, 'tower');
  stepN(world, 300);
  return { screen: SCREEN_TITLE };
}
