# Project: Simultaneous Turn-Based Robot Battler

## Architecture & Constraints
- **Zero-Backend Rule:** All networking must be 100% client-side and $0 to host (static files deployed to Cloudflare Pages or GitHub Pages). Never introduce paid servers, WebSockets servers, or database backends.
- **Deterministic Simulation:** All game logic in `src/engine/` must be pure, deterministic TypeScript using discrete grid coordinates and integer math. Never use physics engines or unseeded `Math.random()`.
- **Strict Separation:** Keep `src/engine/` (pure simulation), `src/net/` (Trystero WebRTC networking), `src/store/` (Zustand state), and `src/views/` (React UI) strictly decoupled.

## Tech Stack
- **Framework:** Vite + React + TypeScript
- **Styling:** Tailwind CSS
- **State:** Zustand
- **Networking:** Trystero (`trystero/mqtt` or `trystero/nostr` strategy) using a Host-Client topology over WebRTC DataChannels
- **QR Codes:** `qrcode.react`

## Core UX Principles
- **Device-to-Seat Ownership:** One connected browser (device) can control 0, 1, or multiple robot seats (enabling local pass-and-play alongside remote players).
- **Three Views:**
  1. `StageView`: TV/Big Screen Host (arena, QR code, ready checkmarks, animations; owns 0 seats by default).
  2. `ControllerView`: Mobile phone private controller (command queue, live orientation indicator, Lock In button, Screen Wake Lock, `localStorage` auto-reconnect).
  3. `FullView`: Remote laptop/tablet (arena + private command queue side-by-side).
- **Mobile Resilience:** Always persist `roomCode` and `robotId` in `localStorage` so phones automatically reclaim their robot after screen sleep or refresh.