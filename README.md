# Tactical Frontline 3D

This ZIP is a local update package based on the current `sfalite/tactical-frontline-3d` repository. It does **not** make any changes to GitHub.

## What this first playable pass contains

- Three.js 3D scene with procedural PBR-style ground, asphalt, concrete, warehouse buildings, barriers, crates, barrels, perimeter walls and a survey beacon.
- First-person mouse-look with pointer lock, WASD movement and jumping.
- Multiplayer player state through the modd.io SDK.
- Rapier 3D deterministic physics for player bodies and environment collisions.
- A fictional field scanner activated by **E** or right-click. It creates a teal scan wave and highlights nearby props temporarily; it does not attack or damage anything.
- Mobile-friendly on-screen Scan and Jump controls.
- HUD with player count, scans, FPS and an entry overlay.

## How to import

1. Download and extract this ZIP.
2. Copy the contained files into the existing `tactical-frontline-3d` project, keeping the folder layout. The unchanged `llms.txt` from your repository can remain in place; it is not needed by the runtime bundle.
3. Keep the existing game slug in `moddio.json` (`bzzw`) so the files target the same modd.io game.
4. Confirm the modd.io project recognizes `npm/package.json`, then run its normal build/security-check/publish flow in modd.io.

No GitHub commit, branch, pull request or repository write was performed. Dependencies are declared under `npm/package.json`; this ZIP does not include `node_modules`.

## Controls

- **WASD**: move
- **Mouse**: look around (click Enter Field to capture the mouse)
- **E / right-click**: scan nearby objects
- **Space**: jump
- Touch devices get the platform's virtual movement stick and Scan/Jump buttons.

## Important prototype note

This is the first pass of the 3D environment and networked movement. Physics, camera feel and player syncing should be verified in the modd.io preview before adding more gameplay systems.
