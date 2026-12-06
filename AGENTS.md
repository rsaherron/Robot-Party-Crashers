# Project: Simultaneous Turn-Based Robot Battler

## Architecture & Constraints
- **Zero-Backend Rule:** All networking must be 100% client-side and $0 to host (static files deployed to Cloudflare Pages or GitHub Pages). Never introduce paid servers, WebSockets servers, or database backends.
- **Deterministic Simulation:** All game logic in `src/engine/` must be pure, deterministic TypeScript using discrete grid coordinates, integer math, and the seeded PRNG in `src/engine/rng.ts`. Never use physics engines or unseeded `Math.random()`.
- **Strict Separation:** Keep `src/engine/` (pure simulation), `src/themes/` & `src/audio/` (swappable presentation/SFX), `src/net/` (Trystero WebRTC networking), `src/store/` (Zustand state), and `src/views/` (React UI) strictly decoupled.

## Documentation & Modularity
Read these docs before making architectural or gameplay changes:
- `docs/GAME_DESIGN.md` — Gameplay philosophy, Party Brawl rules, combat, and configurable pacing.
- `docs/ARCHITECTURE.md` — 5-phase turn pipeline, seeded PRNG contract, WebRTC authority, and registry patterns.
- `docs/ROADMAP.md` — Milestone 1–6 scope and acceptance criteria.

**Registry Rule:** New arenas, game modes, parts, board hazards, visual themes, and sound packs MUST be implemented as self-contained modules registered in their respective `index.ts` registries (`src/engine/arenas/`, `src/engine/modes/`, `src/themes/`, `src/audio/`) rather than hardcoding mode/theme conditionals inside React views.

## Tech Stack & Local Toolchain
- **Framework:** Vite + React + TypeScript
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **State:** Zustand
- **Networking:** Trystero (`@trystero-p2p/mqtt` default + `trystero` Nostr fallback) using a Host-Client topology over WebRTC DataChannels
- **QR Codes:** `qrcode.react`
- **Project-Local Toolchain:** Never install Node.js or dependencies globally. Bootstrap locally with `.\scripts\setup.cmd` (Windows) or `./scripts/setup.sh` (macOS/Linux), and run scripts via `.\scripts\npm.cmd run <script>`. Keep `.tools/` and `node_modules/` gitignored.

## Core UX Principles
- **Device-to-Seat Ownership:** One connected browser (device) can control 0, 1, or multiple robot seats (enabling local pass-and-play alongside remote players).
- **Three Views:**
  1. `StageView`: TV/Big Screen Host (arena, QR code, ready checkmarks, animations, SFX; owns 0 seats by default).
  2. `ControllerView`: Mobile phone private controller (command queue, live orientation indicator, Lock In button, Screen Wake Lock, `localStorage` auto-reconnect).
  3. `FullView`: Remote laptop/tablet (arena + private command queue side-by-side).
- **Mobile Resilience:** Always persist `roomCode` and `robotId`/`ownedSeatIds` in `localStorage` so phones automatically reclaim their robot(s) after screen sleep or refresh.
