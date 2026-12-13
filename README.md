# Ashen Banner — a turn-based tactics campaign

[![make.fun competition](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/feifei123111/ashen-banner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/feifei123111/ashen-banner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

An entry for the [make.fun](https://make.fun) "best turn-based tactics game" bounty.

Warlord Vesskar burned the Larkmere valley and planted his War Banner in every
stronghold he took. Lead a five-hero company — knight, archer, pyromancer, cleric
and scout — across three hand-built battle maps. Rout every foe, or seize the
banner and hold it to the round's end.

## How it plays

- **Initiative queue**: every unit acts once per round, fastest first, heroes and
  foes interleaved. The turn-order bar is the round's clock.
- **Terrain that matters**: pinewood grants cover and evade, highland steadies aim,
  keeps heal, rivers block all but phasing wraiths, and the War Banner is an
  alternate win condition on every map.
- **Combat forecasts**: hover a target to see damage, hit chance, crit and the
  counterattack before you commit. Misses explain themselves in the battle log.
- **Class skills on cooldowns**: Shield Wall taunt, Rain of Arrows, a 3×3 Cinder
  Nova, Mending Light, and a Shadowstep teleport into a boosted crit.
- **An AI that fights back**: foes score every reachable attack — kills first, focus
  the wounded, cut down the healer, end in cover, respect the knight's taunt, fall
  back to keeps when hurt, and rally around the Warlord's Dread Aura.
- **Campaign**: XP, levels and wounds carry through all three chapters; three
  difficulties; synthesized WebAudio sound; full keyboard play (WASD + Enter)
  alongside the mouse; an enemy danger-zone overlay on `T`.

## Layout

- `game/index.html` — page, panels and styling; loads `game/src/main.js`
- `game/src/data.js` — terrain, classes, maps, difficulty
- `game/src/engine.js` — movement, ranges, forecasts, combat resolution
- `game/src/ai.js` — enemy decision scoring
- `game/src/render.js` — canvas board, unit silhouettes, overlays
- `game/src/audio.js` — synthesized sound effects (no audio files)
- `game/src/main.js` — campaign controller, input, animation
- `main.ts` — hand-in: copies `game/` + `screenshots/` out and builds the dossier

Serve `game/` with any static file server and open `index.html` — no build step,
no network requests. MIT licensed.
