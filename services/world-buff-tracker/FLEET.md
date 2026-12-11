# Collector fleet: all seven collectors in one service

`node --max-old-space-size=192 collector/fleet.mjs`

`collector/run.mjs` (one account per service) still works and is the rollback.

## Configuration

- `FLEET_PROFILES`: the collectors this service owns. No default. An unlisted account is never logged in.
- Shared variables apply to every collector (password, tokens, auth host).
- `<KEY>__NAME` applies to one collector, for example `OBPVEAH__AUCTION_COLLECTOR_ENABLED=true`.
- Account, realm and auction permission are never inherited from shared variables. Auction collection is off unless a collector's own variable turns it on.
- `FLEET_MAX_RSS_MB` (default 350): the process exits for a restart if memory stays above it for three minutes.

## Failure handling

| Failure | Effect |
| --- | --- |
| Disconnect, login refusal, bad packet | that collector reconnects, with backoff to 2 minutes |
| Exception or rejection from a collector's timer or socket | that collector restarts, with backoff to 5 minutes |
| Raid checkpoint unreadable | raid polling waits and retries; yell listening continues |
| Error no collector owns, memory ceiling, process crash | all collectors restart together |

An infinite loop in one collector would stall all of them. Separate services do not have that risk.

Health: a `FLEET {...}` log line each minute (ready, reconnects, restarts, queue, memory), plus the existing per-account events.

## Migration (needs the owner's approval)

Merging this code redeploys all seven existing services, because they watch `services/world-buff-tracker/**`. Do that first and confirm they are healthy.

1. Create service `OBFLEET` (`railway add --service OBFLEET`). Variables reference the existing secrets, so no value is copied by hand:
   `railway variables -s OBFLEET --set "WOW_PASSWORD=\${{OBPVEDMFH.WOW_PASSWORD}}"` (likewise `METRICS_PUSH_TOKEN`, `RAID_STATE_KEY`, and `AUCTION_PUSH_TOKEN` once the auction collector moves).
   Also set `WOW_AUTH_HOST`, `METRICS_PUSH_URL`, `WOW_LISTENERS=[]`, `WORLD_CHAT_ENABLED=true`, `RAILPACK_NODE_VERSION=22`, `MALLOC_ARENA_MAX=2`, `FLEET_PROFILES`, and `WOW_LOGIN_ENABLED=false` until the first old service is switched off.
   Deploy from a copy of this folder whose `package.json` has `"start": "node --max-old-space-size=192 collector/fleet.mjs"`: `railway up --service OBFLEET --project <id> --environment <id>`. (`railway environment edit` did not apply root directory or start command in CLI 5.75, so the service is an upload rather than a repository link.)
   Region: `railway service scale --service OBFLEET eu-west=1 us-east=0 iad=0`, matching the other services.
   Restart policy cannot be set from the CLI: set **Always** in the dashboard (the default stops after 3 failed restarts).
2. Move one collector at a time, in this order: `OBPVEDMFH`, `OVHCSW`, `OBPVPSW`, `OBPVEDMFA`, `OBPVESW`, `OBPVEORG`, `OBPVEAH`.
   1. Set `WOW_LOGIN_ENABLED=false` on the old service. Wait for `Collector disabled` in its log.
   2. Add the key to `FLEET_PROFILES`. Wait for `Profile ready <KEY>` and `"ready":true`.
   3. Check the website or feed that collector supplies.
3. After `OBPVEDMFH` and `OVHCSW`, measure memory for a day. Stop if the projection is over budget.
4. After a week without trouble, remove the old deployments. Idle services still use memory.

Never have an account listed in `FLEET_PROFILES` while its old service has logins enabled: the two would kick each other.

Each change to `FLEET_PROFILES` redeploys the fleet and reconnects the collectors already moved.

## Rollback

One collector: remove its key from `FLEET_PROFILES`, wait for the fleet to redeploy, then set `WOW_LOGIN_ENABLED=true` on its old service.

Everything: stop `OBFLEET`, then re-enable each old service (redeploy it if its deployment was removed). Raid checkpoints live in OctoMetrics, so no state moves in either direction.

## Benchmark

`node collector/testing/bench.mjs 300` on Linux, or the "Benchmark collector fleet" workflow. It logs the seven real collectors into `collector/testing/fake-realm.mjs`.
