# Milestone 1: "Moving Dots" Networking & Multi-Device PoC

## Objective
Validate zero-backend WebRTC multiplayer, QR-code phone joining, hybrid remote/local play, and mobile reconnection before building combat mechanics.

## Scope (Build ONLY This)
- **Board:** 5x5 discrete grid with colored directional squares representing robots.
- **Commands:** 4 actions (`FORWARD`, `TURN_LEFT`, `TURN_RIGHT`, `WAIT`).
- **Turn Structure:** Each player queues 3 sequential steps (registers) and clicks **Lock In**.
- **Execution:** Once the Host receives locked-in commands for all active seats, it broadcasts the combined turn bundle. Every client runs `resolveTurn(state, allCommands)` locally and animates Steps 1 -> 2 -> 3 in sync.
- **Collision Rule (PoC):** If a robot tries to move off the grid or into an occupied tile, the move is blocked (robot stays in place).

## Required Directory Structure
```text
src/
├── engine/
│   ├── types.ts        # Robot, Command, GameState, TurnPayload
│   └── simulate.ts     # Pure resolveTurn() function + unit tests
├── net/
│   └── room.ts         # Trystero wrapper (host, join, broadcast, reconnect)
├── store/
│   └── useGameStore.ts # Zustand store
└── views/
    ├── StageView.tsx      # TV Host + QR code pointing to ?room=CODE&mode=controller
    ├── ControllerView.tsx # Phone UI + Wake Lock + orientation indicator + pass-and-play option
    └── FullView.tsx       # Remote split-screen view
```

## Acceptance Tests (Must Verify)
1. **Couch Test:** Laptop in StageView + 2 phones scanning QR code on same Wi-Fi complete a 3-step turn in sync.
2. **Remote Test:** Phone on cellular (Wi-Fi off) connects to Laptop on Wi-Fi.
3. **Hybrid Test:** StageView + ControllerView + FullView all end up with identical robot coordinates after 3 turns.
4. **Sleep Test:** Locking a phone for 60s and unlocking auto-rejoins the room and reclaims the same robot via `localStorage`.
5. **Pass-and-Play Test:** One device claims 2 local seats with a privacy handoff screen between players while a remote device plays simultaneously.