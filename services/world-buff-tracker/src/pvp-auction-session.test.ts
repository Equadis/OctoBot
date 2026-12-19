import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./protocol/update-object.js", () => ({ parseUpdateObject: (raw: unknown) => raw }));

import { createAuctionSession } from "./pvp-auction-session.js";

const HOUR = 3_600_000;
const FITCH = { entry: 8719, guid: 7n };

describe("auction session", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each(["out of range", "destroyed"])("claims again after the auctioneer was %s and returned", async (how) => {
    const start = Math.ceil(Date.now() / HOUR) * HOUR + (how === "destroyed" ? 10 * HOUR : 0) + 60_000;
    vi.useFakeTimers({ now: start });
    const fetchMock = vi.fn(async () => new Response("{}", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    const world = { isReady: true, selfGuid: 1n, queryCreature: vi.fn(), auctionHello: vi.fn() };
    const session = createAuctionSession({
      account: { account: "OBPVEAH", realmName: "N'Zoth" },
      log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
      getWorld: () => world as never,
      env: { AUCTION_COLLECTOR_ENABLED: "true", AUCTION_RULES_APPROVED: "true", AUCTION_PUSH_TOKEN: "token" },
    });
    const see = (units: unknown[], ownerChanges: unknown[] = []) =>
      session.handlers.onWorldObjects?.({ units, ownerChanges } as never);

    session.start();
    see([FITCH]);
    session.handlers.onCreatureName?.(FITCH.entry, "Auctioneer Fitch");
    if (how === "destroyed") session.handlers.onObjectDestroyed?.(FITCH.guid);
    else see([], [{ kind: "out-of-range", guid: FITCH.guid }]);
    see([FITCH]);
    await vi.advanceTimersByTimeAsync(HOUR - 60_000 + 2_000);
    session.stop();

    expect(fetchMock).toHaveBeenCalled();
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain("/claim");
  });
});
