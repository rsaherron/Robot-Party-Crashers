# Development Roadmap: Robot Party Crashers

## Milestone 1: "Moving Dots" Networking & Multi-Device PoC — DONE
- [x] Project-local Node.js LTS toolchain (`.tools/node/`) & GitHub Pages CI/CD
- [x] Pure deterministic 5×5 engine (`FORWARD`, `TURN_LEFT`, `TURN_RIGHT`, `WAIT`)
- [x] Zero-backend Trystero WebRTC Host-Client room & `localStorage` seat reclaim
- [x] `StageView`, `ControllerView` (Wake Lock + orientation preview), `FullView`, and Pass-and-Play Privacy Handoff
- [x] Verified Couch, Cellular Remote, Hybrid, Sleep Reclaim, and Pass-and-Play physical tests

---

## Milestone 2: Core *Party Brawl* & Modular Foundations — DONE (E2E Verified)
- [x] Permanent documentation suite (`GAME_DESIGN.md`, `ARCHITECTURE.md`, `ROADMAP.md`, updated `AGENTS.md`)
- [x] Seeded PRNG (`src/engine/rng.ts`) + modular `arenas/` & `modes/` registries
- [x] Up to 8 seats (`bot-1`..`bot-8`) with customizable names, colors, and bot icons in Lobby
- [x] Host Lobby match configurator (Arena 5×5–11×11, Rounds 1–5, Registers 3–5, Hurry-Up Timer)
- [x] Combat core: recursive chain-shoves, wall slams (`-1 HP`), lethal pits, `lastAttackerId` KO credit (`+2 pts`), survival bonus (`+1 pt`), Round Scoreboard & Match Podium
- [x] Modular `ThemePack` (`neon-arcade`) and Web Audio `SoundPack` (`neon-synth`) with TV mute toggle
- [x] **Acceptance Tests:** 3-tab WebRTC match from Lobby customization -> multi-round combat/shove/pit KO -> Podium, plus zero-regression mobile auto-reclaim

---

## Milestone 3: Between-Round Part Drafting, Weapons & Host Recovery
- [ ] `src/engine/parts/` registry + `DRAFTING` match phase between rounds
- [ ] Private 1-of-3 randomly drawn (seeded) add-on component pick UI on `ControllerView` / `FullView` (with Pass-and-Play privacy handoff)
- [ ] 8–10 initial parts (Laser, Ramming Bumper, Shockwave, Mine, Grapple Hook, Side-Thruster, Turbo Dash, Shield)
- [ ] Active gadget button slots integrated cleanly into `CommandQueue`
- [ ] **Host Connection Recovery & Admin Controls:** Host snapshot persistence (`localStorage`), re-open signaling / hot-swap MQTT ↔ Nostr transport, force-advance stalled turns, and live game-state / seat recovery controls

---

## Milestone 4: Expanded Board Hazards, Multi-Biome Arenas & Damage Glitches
- [ ] `src/engine/hazards/` registry supporting periodic & linked triggers and status effects:
  - Conveyor belts, pinball bumpers, rotating gears
  - Periodic flame throwers (activate every *X* turns)
  - Button-activated remote pistons (linked floor switch → piston)
  - Lava pits, slippery ice floors, freezing gas blowers (freeze 1 turn), and electromagnets (remote pull)
- [ ] Richer multi-hazard arena templates across 5×5, 7×7, 9×9, and 11×11
- [ ] Optional Damage Glitches (taking hits locks or scrambles a register using seeded PRNG)

---

## Milestone 5: Level Editor, Extra Game Modes & Deterministic AI Bots
- [ ] **Level Editor & Pre-Round Collaborative Hazard Placement:** Standalone custom map editor + optional pre-round phase where players take turns placing hazards on the board with automated playability/connectivity checks
- [ ] Additional modes in `src/engine/modes/`: Pure Elimination, King of the Party, Checkpoint Race
- [ ] Deterministic local/host AI bots (selectable in Lobby to fill empty seats for 1–3 human players)

---

## Milestone 6: Hexagonal Maps, Extra Themes & Modding Guide
- [ ] **Hexagonal Grid Boards/Maps:** `GridTopology` abstraction (`SquareGridTopology` vs axial `HexGridTopology`) with 6-directional movement & 60° rotations
- [ ] Second swappable `ThemePack` & `SoundPack` (e.g. *Toybox Chaos*) selectable in Lobby
- [ ] Match superlatives / party awards on Podium
- [ ] Contributor guide (`docs/MODDING.md`) for authoring custom arenas, parts, modes, and themes
