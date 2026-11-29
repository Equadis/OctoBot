# Rogue end-to-end validation workflow

`tools/sim/rogue-validation.mjs` compares a simulated Rogue fight with one or more observed fights. It is a comparison tool, not a tuning tool: it never changes a coefficient, a proc rate or a policy to make the numbers agree, and a "consistent" verdict is not a validation of the engine. Nothing here is live verified until real captures exist.

```powershell
node tools/sim/rogue-validation.mjs --config validation.json --out report.json --md report.md
```

The class is not hard-coded: the same workflow runs for any class the engine can run. A Rogue run needs a rogue build, the poison policies and the outcome tables as explicit inputs, exactly as `tools/sim/reference-scenario.mjs` does.

## Inputs (`octosim-validation-config-v1`)

| Field | Meaning |
|---|---|
| `reference` | The exported Gear Planner build as a reference-adapter request: `build`, `gearById`, `learnedSpellIds`, `rankByAbility`, `policies`, `encounter`, `rows` (the rotation). Same shape as the input of `reference-scenario.mjs`. |
| `scenario` | Alternative to `reference`: an explicit class scenario (the `createExplicitClassEncounter` input). Exactly one of the two is required. |
| `durationMs`, `actorId`, `targetId` | Measured fight duration and identities. The duration is written onto the simulated side. |
| `target` | Measured target description (level, armour...). It is recorded as a measured parameter. Put the values the engine needs into `reference.encounter`; the tool does not copy them for you. |
| `characterStats.measured` | Stats read from the character sheet in game. Compared with the planner values and listed as measured parameters. |
| `observed.logs` | One or more `octosim-combat-log-v1` logs (inline objects or file paths), produced by `tools/sim/combat-normalize.mjs` from an OctoCombatCapture session. Incomplete logs are flagged. |
| `observed.abilityUsage` | Optional `{ability: count}` from the capture. When absent, uses are counted from the log's attack results. |
| `observed.resources` | Optional `{resource: {gained, spent}}`. When absent, summed from the log's resource changes. |
| `sources` | Explicit source classification: `{name, sim?, observed?, category}` with category `ability`, `white`, `poison` or `other`. `sim` and `observed` are the names used on each side. A source not listed is reported as `unclassified:<name>`, never grouped. |
| `assumptions` | Research assumptions the run depends on: `{name, value, reason}`. An empty list is allowed and means none. Kept apart from measured parameters. |
| `iterations` (at least 20), `seed`, `minimumSamples`, `tolerance {absolute, relative}` | Explicit; none is defaulted. |

## Outputs

The JSON report and optional Markdown contain, in this order:

1. **Measured parameters**, then **research assumptions**, then **engine limitations** reported by the run (the adapter's limitation list). The three are never merged.
2. **Comparisons**, each with the observed value, the simulated mean and 95% interval, the difference, the observed value's percentile in the simulation, and a verdict:
   - total damage and DPS;
   - damage by category (white attacks, abilities, poison) and by source;
   - ability counts (capture usage when supplied, otherwise attack results);
   - hit, critical and per-outcome distributions, with the observed Wilson interval and the simulated pooled rate;
   - resource gained and spent per resource;
   - proc frequency per proc id.
3. A summary: how many metrics were consistent, how many deviated (listed by name) and how many had too few samples.

Verdict rules, all stated in each row's `basis`:

- value metrics are `consistent` when the observed value lies inside the simulated 95% interval or within the explicit tolerance, otherwise `deviates`;
- rate metrics are `consistent` when the simulated rate lies inside the observed 95% Wilson interval;
- fewer observed samples than `minimumSamples`, or fewer than 20 simulated iterations, give `insufficient-samples` and no verdict.

One observed fight is one sample. A deviation from a single fight is a prompt to collect more fights and to look at the assumptions, not a reason to change a coefficient.

## What it cannot do yet

- White-attack and poison classification is supplied by you; the tool does not infer it from names.
- The comparison covers what OctoCombatCapture and `combat-text.mjs` can parse. Unparsed lines are listed in the log's `rejected` array and flagged as a note on the report.
- Observed ability usage from casts needs the `SPELLCAST` data of a capture, which the first in-game session will show to be complete or not (see `IN-GAME-TESTING.md`).
- The text patterns in `combat-text.mjs` are English 1.12 patterns and are unverified on OctoWoW.
