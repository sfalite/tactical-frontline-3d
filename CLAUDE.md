# Tactical Frontline 3D — exploration prototype

This is a modd.io multiplayer first-person 3D exploration prototype.

- `sim.ts`: deterministic player movement and Rapier 3D world collision.
- `client/`: Three.js rendering, first-person view, input, environment, scanner visuals.
- `server.ts`: optional server-side hooks.
- `moddio.json`: keep the existing `game` slug (`bzzw`) when importing over the current project.
- `npm/package.json`: browser renderer dependency (`three`) and deterministic Rapier build.

The scanner is a fictional exploration tool: it highlights nearby props and does not damage or attack anything. Keep all assets local to this project and keep the simulation deterministic. Players can use keyboard/mouse or the on-screen touch controls.
