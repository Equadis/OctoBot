# OctoCombatCapture 0.2.0 (experimental, never run in the game yet)
Local recorder for the OctoSim validation tests. Install with `tools/sim/install-addons.ps1` or copy this folder into the 1.12 client's `Interface/AddOns`. The full procedure, the test checklist and what to send back are in `docs/sim/IN-GAME-TESTING.md`.

Commands: `/octocombat start`, `stop`, `mark LABEL`, `snap`, `status`, `clear` (irreversible).

- `start` writes a CONTEXT record (race, class, level, client build, talent ranks, equipped item ids, active buff icons, target level and class) and then records combat messages and a half-second SAMPLE of power, combo points and health.
- `mark` labels the stretch that follows, so one capture can hold several tests. `snap` records the client's own stat sheet.
- Log out or `/reload` to write `WTF/Account/<account>/SavedVariables/OctoCombatCapture.lua`. Back it up before clearing. Other players' names can appear in combat lines; the analysis step replaces unit names, but do not share the raw file.
- No network access, no automatic upload.

Analyse: `node tools/sim/analyse-combat-capture.mjs <OctoCombatCapture.lua> --out DIR`. The raw parser (`combat-captures.mjs`) only checks record format, clocks and sequence; the normalizer turns recognised English 1.12 combat text into the `octosim-combat-log-v1` schema that `docs/sim/core/combat-log-verification.mjs` already validates, and lists every line it does not recognise. Missing events are never zero damage.
