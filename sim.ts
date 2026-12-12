/**
 * Tactical Frontline 3D — deterministic multiplayer movement and world collision.
 * This is an exploration prototype. The scanner is a non-combat interaction.
 */
import { defineSim } from '@moddio/sim';
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { rapier, bodyFingerprint, renderBodies } from '@moddio/sim/rapier';

const WORLD_LIMIT = 54;
const MOVE_SPEED = 7.0;
const JUMP_SPEED = 5.2;
const TAU = Math.PI * 2;

type Player = {
  body: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  move: [number, number];
  scan: boolean;
  scanPrev: boolean;
  scanPulse: number;
  jump: boolean;
  jumpPrev: boolean;
};

type GameState = { players: Record<string, Player> };

function fixedBox(world: any, x: number, y: number, z: number, hx: number, hy: number, hz: number): void {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
  world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.85), body);
}

function createWorld(world: any): void {
  // Ground and perimeter.
  fixedBox(world, 0, -0.5, 0, 60, 0.5, 60);
  fixedBox(world, -55, 1.5, 0, 1, 1.5, 55);
  fixedBox(world, 55, 1.5, 0, 1, 1.5, 55);
  fixedBox(world, 0, 1.5, -55, 55, 1.5, 1);
  fixedBox(world, 0, 1.5, 55, 55, 1.5, 1);

  // Buildings. These colliders match the visible structures in client/main.ts.
  fixedBox(world, -20, 3, -24, 7.5, 3, 6);
  fixedBox(world, 19, 4, -23, 9, 4, 7);
  fixedBox(world, -26, 2.5, 18, 6, 2.5, 5);
  fixedBox(world, 26, 2.5, 19, 7, 2.5, 6);

  // Crates and low barriers around the yard.
  fixedBox(world, -8, 0.7, 0, 0.7, 0.7, 0.7);
  fixedBox(world, -5, 0.7, 1, 0.7, 0.7, 0.7);
  fixedBox(world, 8, 0.7, 10, 0.7, 0.7, 0.7);
  fixedBox(world, 10, 0.7, -7, 0.7, 0.7, 0.7);
  fixedBox(world, 1, 0.75, 18, 0.75, 0.75, 0.75);
  fixedBox(world, 15, 0.7, 18, 0.7, 0.7, 0.7);
  fixedBox(world, -3, 0.65, 12, 2, 0.65, 0.5);
  fixedBox(world, 2, 0.65, 12, 2, 0.65, 0.5);
  fixedBox(world, 7, 0.65, 12, 2, 0.65, 0.5);

  // Non-interactive cylindrical props approximated by square collision volumes.
  fixedBox(world, -12, 0.65, -5, 0.52, 0.65, 0.52);
  fixedBox(world, -10, 0.65, -5, 0.52, 0.65, 0.52);
  fixedBox(world, 12, 0.65, -4, 0.52, 0.65, 0.52);
}

export default defineSim({
  name: 'tactical-frontline-3d',
  version: '2',
  tickRate: 20,
  maxPlayers: 16,
  physics: rapier(RAPIER, { gravity: { x: 0, y: -9.81, z: 0 }, timestep: 1 / 20 }),
  input: {
    move: ['i8', 'i8'],
    yaw: 'u16',
    scan: 'bool',
    jump: 'bool',
  },

  init(ctx): GameState {
    createWorld(ctx.physics);
    return { players: {} };
  },

  join(state: GameState, id: string, ctx: any, _info: any): void {
    const world = ctx.physics;
    // Keep new arrivals in the open spawn yard instead of inside a building.
    const x = (ctx.rng() * 8) - 4;
    const z = (ctx.rng() * 6) + 1;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, 1.05, z)
        .lockRotations()
        .setLinearDamping(4.5)
        .setAngularDamping(1.0),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.34, 0.9, 0.34).setFriction(0.0).setRestitution(0.0),
      body,
    );
    state.players[id] = {
      body: body.handle,
      x,
      y: 1.05,
      z,
      yaw: 0,
      move: [0, 0],
      scan: false,
      scanPrev: false,
      scanPulse: 0,
      jump: false,
      jumpPrev: false,
    };
  },

  leave(state: GameState, id: string, ctx: any): void {
    const p = state.players[id];
    if (p) {
      const body = ctx.physics.getRigidBody(p.body);
      if (body) ctx.physics.removeRigidBody(body);
      delete state.players[id];
    }
  },

  onInput(state: GameState, id: string, input: any): void {
    const p = state.players[id];
    if (!p) return;
    p.move = [input.move[0] / 127, input.move[1] / 127];
    p.yaw = (input.yaw / 65535) * TAU;
    p.scan = Boolean(input.scan);
    p.jump = Boolean(input.jump);
  },

  step(state: GameState, ctx: any): void {
    const world = ctx.physics;
    const ids = Object.keys(state.players).sort();

    for (const id of ids) {
      const p = state.players[id];
      const body = world.getRigidBody(p.body);
      if (!body) continue;

      const forward = -p.move[1];
      const side = p.move[0];
      const sin = Math.sin(p.yaw);
      const cos = Math.cos(p.yaw);
      let vx = (-sin * forward + cos * side) * MOVE_SPEED;
      let vz = (-cos * forward - sin * side) * MOVE_SPEED;
      const length = Math.sqrt(vx * vx + vz * vz);
      if (length > MOVE_SPEED) {
        vx = (vx / length) * MOVE_SPEED;
        vz = (vz / length) * MOVE_SPEED;
      }

      const velocity = body.linvel();
      let vy = velocity.y;
      const translation = body.translation();
      if (p.jump && !p.jumpPrev && translation.y <= 1.02 && velocity.y < 0.75) vy = JUMP_SPEED;
      body.setLinvel({ x: vx, y: vy, z: vz }, true);

      if (p.scan && !p.scanPrev) p.scanPulse += 1;
      p.scanPrev = p.scan;
      p.jumpPrev = p.jump;
    }

    world.step();

    for (const id of ids) {
      const p = state.players[id];
      const body = world.getRigidBody(p.body);
      if (!body) continue;
      const t = body.translation();
      p.x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, t.x));
      p.y = t.y;
      p.z = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, t.z));
    }
  },

  fingerprint(state: GameState, id: string, { physics }: any) {
    const p = state.players[id];
    return p ? bodyFingerprint(physics, p.body) : null;
  },

  render(state: GameState, { physics }: any) {
    return { ...state, bodies: renderBodies(physics) };
  },
});
