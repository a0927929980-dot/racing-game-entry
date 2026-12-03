# Apex Horizon — 2D Arcade Racing (`best-racing-game-20261202-2000`)

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/a0927929980-dot/racing-game-entry/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/a0927929980-dot/racing-game-entry/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Offline 2D top-down arcade racing game built with zero external runtime dependencies.

## Features
- **3 Themed Tracks**: Night City (`城市夜赛`), Desert Offroad (`沙漠越野`), Rainy Mountain (`雨夜山道`) with distinct palettes, road surfaces, hazards, and difficulty ratings.
- **6 Selectable Cars**: Distinct top-down silhouettes and Speed / Accel / Handling stat profiles (`Apex-GT`, `Vortex-X`, `Drift-86`, `Dune-Ranger`, `Phantom-EV`, `Iron-Bull`).
- **3 Game Modes**: Time Trial (`计时赛` with deterministic par/best ghost), Race (`竞速赛` vs 5 AI opponents), and Free Practice (`自由练习`).
- **8 Power-ups**: Nitro Boost, Energy Shield, Banana Peel, Homing Missile, Oil Slick, EMP Shockwave, Magnet Pull, and Phantom Overdrive.
- **Core Mechanics**: 3-tier drift mini-turbos & drift score banking, nitro boost gauge, 4-track Garage upgrade system, live Sunny/Rain/Night weather switching, procedural Web Audio SFX, and complete HUD (lap, position, timers, nitro, item slot, minimap).

The five start lights share a rev meter. Feather the throttle and hold it in the green band at lights-out for a launch boost. The 100 and 50 boards mark the approach to sharp corners. Brake before turn-in or start a drift early to carry more speed out of the apex.

## Controls
- `W` / `ArrowUp`: Accelerate
- `S` / `ArrowDown`: Brake / Reverse
- `A` / `D` or `ArrowLeft` / `ArrowRight`: Steer
- `Space`: Drift (charge Tier 1–3 mini-turbo & nitro)
- `Shift`: Activate Nitro
- `E`: Use Held Power-up
- `V`: Cycle Weather (Sunny / Rain / Night)
- `P` / `Esc`: Pause

## Run Locally

```sh
node serve.ts
```

Open `http://127.0.0.1:8080` in desktop Chrome.

## Verify & Package

```sh
node --test tests/*.test.mjs
MAKEFUN_OUTPUT_DIR=/tmp/mf_out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
