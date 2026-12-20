import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./protocol/update-object.js", () => ({ parseUpdateObject: (raw: unknown) => raw }));

import { createAuctionSession, pvpAuctionEligible } from "./pvp-auction-session.js";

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
  it.each([
    { login:"PBPVPAHH", auctioneer:"Auctioneer Stampi", faction:"horde" },
    { login:"OBPVPSW", auctioneer:"Auctioneer Cazarez", faction:null },
  ])("claims the correct market only after discovering $auctioneer", async ({login,auctioneer,faction}) => {
    const now = Math.ceil(Date.now() / HOUR) * HOUR + 20 * HOUR;
    vi.useFakeTimers({now});
    const fetchMock = vi.fn(async () => new Response("{}",{status:201}));
    vi.stubGlobal("fetch",fetchMock);
    const world={isReady:true,selfGuid:1n,queryCreature:vi.fn(),auctionHello:vi.fn()};
    const env={AUCTION_COLLECTOR_ENABLED:"true",AUCTION_RULES_APPROVED:"true",AUCTION_PUSH_TOKEN:"token",AUCTIONEER_NAME:auctioneer};
    const account={account:login,realmName:"Y'Shaarj"};
    expect(pvpAuctionEligible(account,env)).toBe(true);
    expect(pvpAuctionEligible(account,{...env,AUCTION_RULES_APPROVED:"false"})).toBe(false);
    const session=createAuctionSession({account,env,log:{debug:vi.fn(),info:vi.fn(),warn:vi.fn(),error:vi.fn()} as never,getWorld:()=>world as never});
    session.start();
    session.handlers.onWorldObjects?.({units:[FITCH],ownerChanges:[]} as never);
    session.handlers.onCreatureName?.(FITCH.entry,"Auctioneer Fitch");
    expect(fetchMock).not.toHaveBeenCalled();
    session.handlers.onCreatureName?.(FITCH.entry,auctioneer);
    await vi.advanceTimersByTimeAsync(1000);
    const url=new URL(String((fetchMock.mock.calls[0] as unknown[])[0]));
    expect(url.searchParams.get("realm")).toBe("Y'Shaarj");
    expect(url.searchParams.get("faction")).toBe(faction);
    expect(world.auctionHello).toHaveBeenCalledWith(FITCH.guid);
    session.stop();
  });
  it("drains NPCs from crowded pre-ready create packets without more world updates",async()=>{
    vi.useFakeTimers({now:Math.ceil(Date.now()/HOUR)*HOUR+60_000});
    const world={isReady:false,selfGuid:1n,queryCreature:vi.fn(),auctionHello:vi.fn()};
    const env={AUCTION_COLLECTOR_ENABLED:"true",AUCTION_RULES_APPROVED:"true",AUCTION_PUSH_TOKEN:"token"};
    const session=createAuctionSession({account:{account:"PBPVPAHH",realmName:"Y\'Shaarj"},env,getWorld:()=>world as never,log:{debug:vi.fn(),info:vi.fn(),warn:vi.fn(),error:vi.fn()} as never});
    const units=Array.from({length:26},(_,i)=>({entry:i+1,guid:BigInt(i+1)}));
    session.handlers.onWorldObjects?.({units,ownerChanges:[]} as never);
    expect(world.queryCreature).not.toHaveBeenCalled();world.isReady=true;session.start();
    await vi.advanceTimersByTimeAsync(6000);expect(world.queryCreature).toHaveBeenCalledTimes(26);expect(world.queryCreature).toHaveBeenCalledWith(26,26n);session.stop();
  });
  it("uses explicit late slots for one-shot jobs and permits another fresh session after failure",async()=>{
    const slot=Math.ceil(Date.now()/HOUR)*HOUR+30*HOUR;
    vi.useFakeTimers({now:slot+60000});
    const fetchMock=vi.fn(async()=>new Response("{}",{status:201}));vi.stubGlobal("fetch",fetchMock);
    const env={AUCTION_COLLECTOR_ENABLED:"true",AUCTION_RULES_APPROVED:"true",AUCTION_PUSH_TOKEN:"token"};
    const account={account:"PBPVPAHH",realmName:"Y'Shaarj"};
    for(let i=0;i<2;i++){
      const onResult=vi.fn();const world={isReady:true,selfGuid:1n,queryCreature:vi.fn(),auctionHello:vi.fn()};
      const session=createAuctionSession({account,env,getWorld:()=>world as never,log:{debug:vi.fn(),info:vi.fn(),warn:vi.fn(),error:vi.fn()} as never,job:{slot,mode:"manual",onResult}});
      session.start();session.handlers.onWorldObjects?.({units:[FITCH],ownerChanges:[]} as never);
      session.handlers.onCreatureName?.(FITCH.entry,"Auctioneer Stampi");
      await vi.advanceTimersByTimeAsync(10);expect(world.auctionHello).toHaveBeenCalled();
      session.handlers.onAuctionHello?.({guid:FITCH.guid,houseId:0} as never);
      await vi.advanceTimersByTimeAsync(10);expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ok:false}));session.stop();
    }
    const claims=fetchMock.mock.calls.filter(call=>String((call as unknown[])[0]).includes("/claim"));
    expect(claims).toHaveLength(2);
  });
});
