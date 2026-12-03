# Apex Horizon — 3D Arcade Racing (`best-racing-game-20261202-2000`)

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/a0927929980-dot/racing-game-entry/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/a0927929980-dot/racing-game-entry/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A three-lap arcade racer with a local Three.js WebGL chase camera, rear-view mirror, overhead helicopter view and Canvas tactical view. All tracks, chassis, art and audio load offline.

## Racing

Race Night City, Desert Offroad and Rainy Mountain in a single race, time trial, free practice or the three-round Grand Prix Cup. The six chassis have different bodies, handling and acceleration. Score 25, 18, 15, 12, 10 or 8 championship points by position and earn two more for the fastest lap. Refit between rounds using race credits.

Hold the launch RPM in the green band at lights-out. Follow a rival closely to charge a slipstream, steer through the cyan boost pads, and land the bridge crest on the road for a boost. Carry a drift through a turn to bank a mini-turbo on release. Sector colours compare the split with the session and personal bests. Time Trial records your fastest lap as a 3D echo.

## Controls

| Action | Input |
| --- | --- |
| Accelerate, brake and steer | WASD or arrow keys |
| Drift, nitro and use item | Space, Shift and E |
| Switch chase, helicopter and tactical cameras | C |
| Toggle mouse steering | M or the HUD button |
| Drive with the mouse | Move horizontally to steer, hold left to accelerate, hold right to drift |
| Change weather, pause | V and P / Esc |

## Run locally

Run `node serve.ts` and open `http://127.0.0.1:8080` in desktop Chrome. Tactical view also works when WebGL is unavailable. A static HTTP server can serve the contents of `game/` directly.

## Verify and package

```sh
node --test tests/*.test.mjs
node tests/offline_race.mjs
node tests/capture_v3_shots.mjs
MAKEFUN_OUTPUT_DIR=/tmp/mf_out node main.ts
```

The two browser checks launch headless desktop Chrome with external requests blocked. Set `CHROME_BIN` to choose the Chrome executable. The capture script drives the same race engine used during play. The studio portraits and circuit meshes are built from the original modeling tools in `tools/art/`. The runtime includes the MIT-licensed Three.js r180 distribution in `game/vendor/`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
