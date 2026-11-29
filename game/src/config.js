// Tumbleworks — a physics sandbox. Shared constants for the world and the loop.
// The world is a fixed logical stage (1280 x 720) that the renderer scales to the
// canvas, so a screenshot at any window size shows the same scene.
export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
export const STEP = 1 / 60;
export const GRAVITY = 1500; // px / s^2 at 1x gravity
export const MAX_BODIES = 160;
export const SOLVER_ITERATIONS = 60;
export const SLEEP_SPEED = 12; // px/s below which a body starts falling asleep
export const SLEEP_FRAMES = 45;
export const BEST_KEY = 'tumbleworks-best-mayhem';

// Materials: restitution (bounciness), friction, density (mass per area).
export const MATERIALS = {
  wood: { restitution: 0.15, friction: 0.5, density: 0.0016, color: '#d9a066', dark: '#a9763f' },
  rubber: { restitution: 0.85, friction: 0.6, density: 0.0012, color: '#ff5d73', dark: '#c22e44' },
  steel: { restitution: 0.05, friction: 0.4, density: 0.0048, color: '#8d9bb5', dark: '#5c6b85' },
  ice: { restitution: 0.1, friction: 0.02, density: 0.0012, color: '#aee6f5', dark: '#6fb7cc' },
  wheel: { restitution: 0.2, friction: 0.9, density: 0.002, color: '#3a3f4a', dark: '#23262e' },
  balloon: { restitution: 0.4, friction: 0.3, density: 0.0002, color: '#ffb03a', dark: '#d18a1d' },
  glass: { restitution: 0.3, friction: 0.25, density: 0.001, color: '#bfe3ff', dark: '#7fb6dd' },
};
