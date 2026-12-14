import { describe, expect, it } from "vitest";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { startHost } from "@dm-bench/host";
import { testLimits } from "./with-host.ts";
import { valueOf } from "./steps.ts";

/* Nothing that keeps the process alive starts before the Host's server listens. The system never
   refuses to listen on 127.0.0.1 in a test, so the test looks at the moment between the call and
   the listening: a timer set there would outlive a Host that could not listen, and a program
   whose Host could not listen would not end by itself. */

// The timers of this process that keep it alive, as Node counts them.
const timers = (): number =>
  process.getActiveResourcesInfo().filter((kind) => kind === "Timeout").length;

describe("the start of a Host", () => {
  it("sets no timer before its server listens", async () => {
    expect.hasAssertions();

    const before = timers();
    const starting = startHost({ harness: new StandIn(), limits: testLimits });
    const whileListening = timers();
    const host = valueOf(await starting);

    await host.stop();

    expect(whileListening).toBe(before);
  });
});
