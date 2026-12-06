# Technical Architecture: Robot Party Crashers

## 1. Core Architectural Invariants
1. **Zero-Backend Hosting:** 100% static client bundle hosted on GitHub Pages (`/Robot-Party-Crashers/`) or Cloudflare Pages. Signaling uses Trystero over public MQTT-over-WebSocket brokers (`@trystero-p2p/mqtt`) with a Nostr fallback (`trystero`).
2. **Pure Deterministic Simulation (`src/engine/`):**
   - Zero `Math.random()`, zero `Date.now()`, zero DOM/React/Trystero imports.
   - Discrete integer grid math and seeded Mulberry32 PRNG (`src/engine/rng.ts`) guarantee every client computes the exact same `GameState` and `hashGameState()` checksum.
3. **Strict Layer Separation:**
   - `src/engine/` — Pure domain types, seeded PRNG, arena/mode registries, and `resolveTurn()`.
   - `src/themes/` & `src/audio/` — Swappable visual `ThemePack` tokens/icons and Web Audio `SoundPack` synthesizers.
   - `src/net/` — Trystero WebRTC room wrapper (`room.ts`), wire protocol (`protocol.ts`), and `localStorage` persistence (`storage.ts`). All Trystero imports stay isolated in `src/net/room.ts`.
   - `src/store/` — Zustand store (`useGameStore.ts`) bridging engine, networking, audio cues, animation frames, and Pass-and-Play privacy handoffs.
   - `src/components/` & `src/views/` — Pure React presentation reading/dispatching through `useGameStore`.

---

## 2. Deterministic 5-Phase Register Pipeline

`resolveTurn(state, commandsByRobotId)` executes `0 .. config.registersPerTurn - 1` steps sequentially. Each `resolveStep` runs five cleanly ordered sub-phases:

```
1. Movement & Chain-Shoves
   ├─ Apply TURN_LEFT / TURN_RIGHT / WAIT
   ├─ Resolve HEAD_ON, CONTESTED, and OUT_OF_BOUNDS bounces
   └─ Resolve recursive chain-shoves + WALL_SLAM (-1 HP) with seeded tie-breaking
2. Weapons & Gadgets (M3 Extension Hook)
3. Board Hazards
   └─ M2: PIT instant elimination (crediting lastAttackerId)
   └─ M4: Conveyors, rotating gears, bumpers, floor lasers
4. Damage, Glitches (M4 Hook) & KOs
   └─ Award +2 pts & +1 KO on elimination; emit callouts & SFX cues
5. Mode Scoring & Round Check
   └─ GameModeDefinition.checkRoundEnd() -> finalizeRound() if ended
```

### Seeded PRNG Contract (`src/engine/rng.ts`)
- `createRng(seed)` implements Mulberry32 (`uint32` arithmetic) for deterministic spawn shuffling, tie-breaks, part drafts (M3), and glitch scrambles (M4).
- `deriveSeed(matchSeed, round, salt)` mixes integers via Murmur-style avalanche shifts so any step/round calculation is reproducible from `(matchSeed, round, salt)` alone.

---

## 3. Modular Registries (How to Add Content)

| Registry | Path | Interface |
| :--- | :--- | :--- |
| **Arenas** | `src/engine/arenas/index.ts` | `ArenaTemplate` (`id`, `name`, `gridSize`, `tiles`, `spawnPoints`) |
| **Game Modes** | `src/engine/modes/index.ts` | `GameModeDefinition` (`id`, `name`, `koPoints`, `survivalPoints`, `checkRoundEnd`, `finalizeRound`) |
| **Visual Themes** | `src/themes/index.ts` | `ThemePack` (`id`, `name`, `classes`, `botIcons`) |
| **Sound Packs** | `src/audio/index.ts` | `SoundPack` (`id`, `name`, `unlock`, `play`, `playBatch`) |
| **Parts (M3)** | `src/engine/parts/` *(planned)* | `PartDefinition` (draftable active/passive abilities) |
| **Hazards (M4)** | `src/engine/hazards/` *(planned)* | `TileHazardDefinition` (tile step/end hooks) |

Never hardcode mode names, arena layouts, theme colors, or audio synth logic inside React views—always register a module and look it up by ID.

---

## 4. WebRTC Host-Client Authority & Mobile Resilience

- **Seat Ownership (`ownerClientId`):** Seats (`bot-1`..`bot-8`) belong to a persistent UUID stored in `localStorage`, NOT ephemeral WebRTC `peerId`s. Disconnecting (`onPeerLeave`) marks `connected: false` without dropping the seat or losing match state.
- **Secret Queues:** `SUBMIT_COMMANDS` payloads are stored privately on the Host (`StageView`) until every **alive** active seat has locked in (or the hurry-up timer expires), at which point Host broadcasts `TURN_BUNDLE { round, turn, commandsByRobotId, expectedHash }`.
- **Hash Verification:** Clients compute `resolveTurn()` locally and compare `finalHash === payload.expectedHash`. Any mismatch triggers `REQUEST_SNAPSHOT` for automatic self-healing.
- **Sleep / Wake Recovery:** Clients send `PING`/`PONG` every 4s and monitor `visibilitychange` + `online`. On wake, if Host doesn't `PONG` within 1.8s, the client cleanly leaves and rejoins the Trystero room and re-sends `HELLO` with its saved `ownedSeatIds`.
- **Multi-Tab Testing (`?device=`):** `storage.ts` appends an optional `?device=<id>` query suffix to `localStorage` keys and `room.ts` sets `identity: 'none'` so multiple tabs in one browser simulate independent devices cleanly.

---

## 5. Planned Extensibility Hooks (M3–M6 Backlog)

- **Linked Hazard Triggers & Status Effects (M4):** `TileHazardDefinition` will support periodic turn cadence (`everyXTurns` for flame throwers), linked coordinate pairs (`button -> piston`), directional pull/slide resolution (`ice`, `electromagnet`, `conveyor`), and per-robot status effects (`frozenTurns` for freezing gas blowers).
- **Map Playability Validator (`validateArenaPlayability`, M5):** Pure BFS/flood-fill validation in `src/engine/arenas/` verifying all spawn tiles sit on safe floor and remain mutually reachable before committing custom maps or player-placed pre-round hazards.
- **Host Recovery & State Persistence (M3):** Host snapshots serialized to `localStorage` alongside hot-swappable transport reconnection (`mqtt` ↔ `nostr`) and Host admin overrides (force-resolve stalled turn, jump round/lobby, reassign or remove seats).
- **Grid Topology Abstraction (`GridTopology`, M6):** Decouples neighbor, step-vector, and rotation math (`SquareGridTopology` 4-direction 90° vs `HexGridTopology` axial `(q, r)` 6-direction 60°) so hexagonal maps plug directly into the same deterministic turn pipeline.
