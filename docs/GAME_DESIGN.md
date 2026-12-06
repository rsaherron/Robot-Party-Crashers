# Game Design: Robot Party Crashers

## 1. Philosophy & Pillars
- **30-Second Couch Learnability, Escalating Chaos:** Round 1 requires zero rulebook lecture—pick up your phone, queue moves (`FORWARD`, `TURN_LEFT`, `TURN_RIGHT`, `WAIT`), and shove rivals around. Between rounds, private **Part Drafting** bolts wild gadgets and weapons onto each bot so Round 3 erupts into glorious slapstick mayhem.
- **Ultra-Short Default Matches, Fully Configurable:** A standard match finishes in **3–5 minutes** (Best-of-3 quick rounds on a compact 7×7 arena, 3 registers per turn, 25s hurry-up timer). Hosts can dial up board size (5×5 to 11×11), round count (1–5), registers per turn (3–5), turn timer (Off to 60s), and player count (up to 8 seats).
- **No Early-Out Spectating Penalty:** Getting shoved into a pit is funny, not punishing. Knocked-out players cheer on the final ~20 seconds of the round and respawn fresh at the start of the next round with cumulative score and a newly drafted part.
- **Modular & Swappable Everything:** Game modes, arenas, robot parts, board hazards, visual themes, and sound packs are implemented as self-contained registries so content grows incrementally without rewrites.

---

## 2. Flagship Mode: *Party Brawl* (Milestone 2)

### Match Structure
1. **Lobby (`LOBBY`):**
   - Players scan the QR code or join via Room Code (`ControllerView` on phones, `FullView` on remote laptops/tablets, `StageView` on TV/big screen).
   - Each player customizes their robot's **name** (up to 16 chars), **color**, and **icon**.
   - Host configures Arena size, Rounds (`1`, `3`, `5`), Registers (`3`, `4`, `5`), and Hurry-Up Timer (`Off`, `15s`, `25s`, `40s`), then clicks **Start Match**.
2. **Round Play (`PLAYING`):**
   - Robots spawn at deterministically shuffled perimeter positions with `3 / 3 HP`.
   - Each turn, alive robots secretly queue `N` commands (`3` default) and press **Lock In**.
   - Once the first alive player locks in (when timer > 0), a **Hurry-Up Countdown** begins; anyone still unlocked when time expires executes `WAIT` commands.
   - All locked-in queues resolve simultaneously step-by-step (`Step 1 -> Step 2 -> Step 3`), animating shoves, wall slams, and pit falls across all connected screens.
   - A round ends immediately when **<= 1 robot remains alive** (for 2+ player matches) OR after **6 turns** (`maxTurnsPerRound`).
3. **Round Scoreboard (`ROUND_OVER`):**
   - **KO Credit:** `+2 pts` for every opponent knocked out by your shove (into a wall slam or pit).
   - **Survival Bonus:** `+1 pt` for each robot still alive when the round ends.
   - *(Milestone 3 adds Private 1-of-3 Part Drafting here before the next round begins.)*
4. **Match Podium (`MATCH_OVER`):**
   - After `totalRounds` complete, the highest total score wins (tie-breaker: `totalKos`). Host can **Play Again** or **Return to Lobby** keeping all players and customizations intact.

---

## 3. Movement, Pushing & Combat Rules

Every register step resolves simultaneously using discrete grid integer math:
- **Rotations & Wait (`TURN_LEFT`, `TURN_RIGHT`, `WAIT`):** Always succeed; robot stays on its tile.
- **Voluntary Wall Walk:** Moving `FORWARD` into an arena outer edge stops the robot with **0 damage** (`OUT_OF_BOUNDS`).
- **Head-On & Contested Tile Clashes:** Two robots moving `FORWARD` into each other (`HEAD_ON`) or into the same empty tile (`CONTESTED`) both bounce back to their starting tiles with **0 damage**.
- **Chain-Shoves:** Moving `FORWARD` into an occupied robot pushes that robot—and any line of robots behind it—1 tile in your movement direction! Every pushed robot tracks `lastAttackerId = pusher.id`.
- **Wall Slam (`-1 HP`):** If a chain-shove pushes a robot against the outer arena edge, the shove is blocked (`WALL_SLAM`) and the robot pinned against the wall takes **1 HP damage** (`lastAttackerId = pusher.id`). Reaching `0 HP` eliminates the bot and awards `+2 pts` & `+1 KO` to the pusher.
- **Pits (Instant KO):** Stepping or being shoved onto a `PIT` tile eliminates the robot immediately (`0 HP`). If `lastAttackerId` is set (and not self), the attacker earns `+2 pts` & `+1 KO`.
- **Dead Robots:** Eliminated robots are removed from collision checks (`!alive`) so they never block remaining players.

---

## 4. Planned Incremental Mechanics & Backlog (Milestones 3–6)
- **Milestone 3 (Randomly Drawn Add-On Components & Host Recovery):**
  - **Randomly Drawn Part Drafting:** Between rounds, players privately draft 1 add-on component from a small random selection drawn deterministically via seeded PRNG (Laser, Ramming Bumper, Shockwave, Proximity Mine, Grapple Hook, Side-Thruster, Turbo Dash, Energy Shield).
  - **Host Recovery & Live Controls:** Host tools to recover from WebRTC/broker hiccups (reopen signaling, hot-swap MQTT ↔ Nostr transport, recover active match state from `localStorage`), force-advance/skip stalled turns, adjust match state, and reassign/remove seats.
- **Milestone 4 (Expanded Hazard Catalog & Damage Glitches):**
  - **Board Hazards:** Conveyor belts, periodic flame throwers (activate every *X* turns with clear visual telegraphing), button-activated remote pistons (linked floor switch → piston tile pairs), lava pits, slippery ice floors (momentum slide), freezing gas blowers (freeze a robot for 1 turn), electromagnets (pull robots from a distance), pinball bumpers, and rotating gears.
  - **Damage Glitches:** Optional glitch rule where taking damage locks or scrambles a command register.
- **Milestone 5 (Level Editor, Extra Modes & AI Bots):**
  - **Level Editor & Pre-Round Collaborative Hazard Placement:** Standalone custom map editor PLUS an optional pre-round party phase where players take turns placing hazards on the arena before each round—backed by automated playability/reachability checks so maps are never soft-locked.
  - **Extra Modes & AI Bots:** Pure Elimination, King of the Party, Checkpoint Race, and deterministic AI fill-in bots.
- **Milestone 6 (Hexagonal Maps, Theme/Sound Packs & Party Awards):**
  - **Hexagonal Grid Boards:** Optional hex-grid maps with 6-directional movement and 60° rotations.
  - **Polish & Modding:** Additional swappable visual themes/sound packs, match superlatives (*Bully Bot*, *Pit Magnet*, *Untouchable*), and modding guide.
