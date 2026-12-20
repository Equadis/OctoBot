# Auction House recovery report, 11 December 2026 (21:50 UTC)

**Bottom line: the approved fixes are live and one combined collector service is built and tested. Scanning stays off: the new design is estimated at $3.85 to $5.30 a month, which does not yet prove it fits in $5.**

## Trial running (approved)

PR [#87](https://github.com/Equadis/OctoBot/pull/87) is merged. It redeployed nothing: the seven services do not auto-deploy.

New service **OBFLEET** (Amsterdam, like the others) now runs two collectors in one process:

| Collector | Moved at | State |
| --- | --- | --- |
| Darkmoon Horde (`OBPVEDMFH`) | 21:31 UTC | ready, 0 reconnects, events and World Chat flowing |
| Hardcore (`OVHCSW`) | 21:34 UTC | ready, 0 reconnects |

Each old service was switched off (`WOW_LOGIN_ENABLED=false`) and confirmed idle before the new one logged in, so no account ever had two sessions. Secrets are references to the existing variables, checked by hash.

**First reading, 8 minutes in:** the whole fleet uses 45 MB (container figure), for two collectors that used about 170 MB as separate services. Too early to project seven. Measure again after a day.

Two things the CLI could not do:
- **Restart policy:** please set OBFLEET to **Always** in the dashboard. The default stops after 3 failed restarts.
- **Updates:** OBFLEET is an upload, not linked to GitHub, so code changes need `railway up`. Steps are in PR [#88](https://github.com/Equadis/OctoBot/pull/88).

The two old services sit idle and still cost about $0.70 a month each. Remove their deployments after a clean day.

## Still waiting on you

1. **Delete the temporary copies** (a safety check stopped me). Both hold private chat:
   - `D:\octobot-d1-restore-test`
   - `C:\Users\Oliver Duncan\AppData\Local\Temp\claude\s\380422698047\scratchpad\r2check`
2. **Cloudflare billing date: not verified.** The dashboard needs your sign-in. `AUCTION_BILLING_START` is still my assumption of 9 December.

## Done

| Item | Result |
| --- | --- |
| PR #86 | merged; Worker version `b07b94d2` live, bindings correct including the rate limit, collection still paused; summary, items and status return 200 |
| Memory fix | on all seven collectors, all reporting |
| Backup check before deleting | re-downloaded from R2, checksum matches; bucket private, no expiry rule, cleanup code never touches `backups/` |
| 18 legacy tables | dropped; database 4.76 GB to 637 MB; 13 unrelated tables kept; about 40 rows written |
| Undo window | D1 Time Travel, bookmark `000000bf-0000195e-0000513d-3b5b5a219d5c8239c2c877142e751ece`, 30 days |

**One incident, caused by the deletion.** Dropping `ah_listings` timed out and reset the database for a moment. The drop had completed. `OBPVEORG` was starting at that instant, received an error page, crashed and stayed down about 5 minutes (about 23:24 to 23:29 UTC). A redeploy fixed it. PR #87 stops that crash recurring.

The budget audit still reports 4.76 GB storage because it takes the highest value of the last 24 hours. It should pass from about 23:30 UTC on 11 December. Every other measure passes.

## One service for all seven collectors

`collector/fleet.mjs`: seven independent game sessions in one process.

- Each has its own settings, reconnects, restarts and health line.
- A crash in one collector's code restarts only that one.
- A memory ceiling restarts the service before a leak becomes a bill.
- Passwords and tokens stay in Railway variables, referenced, not copied.
- Auction collection is off unless a collector's own variable enables it.

Tested: all seven real collectors log into a local fake game server, hold exactly one session each, and a kicked one reconnects alone. 16 collector tests and 1,351 existing tests pass. **Not yet run against the real game servers.**

Weaknesses: a process-wide crash stops all seven, and an endless loop in one would stall all.

### Benchmark (GitHub Linux runner, Node 24, synthetic traffic, 5 minutes each)

| Design | Memory | CPU (of one core) | Upload to ingest |
| --- | ---: | ---: | ---: |
| **One process** | **65 MB** | **0.34%** | **35 KB/min** |
| One process, seven threads | 176 MB | 0.96% | 53 KB/min |
| Seven processes | 258 MB | 0.93% | 52 KB/min |
| Seven processes under npm (today) | 398 MB | 0.94% | 52 KB/min |

A full auction scan adds about 33 MB while it runs.

## Railway cost per month

Rates: memory $10 per GB, CPU $20 per core, network out $0.05 per GB.

| Part | Today (seven services) | One service (estimate) |
| --- | ---: | ---: |
| Collector memory | $5.70 (573 MB measured) | $1.00 to $1.80 (100 to 180 MB) |
| Collector CPU | $0.70 | $0.30 to $0.70 |
| Collector network | $1.25 (about 25 GB) | $1.00 to $1.25 |
| Discord moderation bot | $1.45 (127 MB) | $1.45 |
| Hourly PvE scan | | $0.10 |
| Test project (stopped) | $0 | $0 |
| **Total** | **about $9.10** | **$3.85 to $5.30** |

- The memory estimate is the uncertain part. Today's services use 1.44 times the benchmark figure.
- **The $3.50 to $4.00 target is unlikely without also shrinking the Discord bot.** The same memory setting may help it; it is unmeasured and I have not changed it.
- Network cost is now explained: it is real traffic, mostly game connections, so consolidation cuts little of it.
- This billing period (to 18 December) is already over: $10.85 used, $15.22 forecast by Railway.
- No hard limit is set.

## Moving over, and rolling back

Full steps are in `services/world-buff-tracker/FLEET.md` on the PR branch.

1. Merge PR #87. **This redeploys all seven services** with the refactored code.
2. Create `OBFLEET`. Move two low-risk collectors (Darkmoon Horde, Hardcore) by disabling the old login before adding the new one.
3. Measure for a day. Continue only if the projection holds.
4. Rollback: remove the key from the new service, re-enable the old one. No data moves.

## Auction House

- Not enabled. No production scan has run.
- When the budget is proven: N'Zoth only, hourly. PvP and Hardcore stay disabled.
- Real scan cost gets measured then. Faster scanning is decided from that measurement; Cloudflare's limit alone would allow 15 minutes.

## D1 reads

The population fix cut reads from about 3.4 billion to about 150 million a day (32-minute sample). Check the full total for 11 December tomorrow.
