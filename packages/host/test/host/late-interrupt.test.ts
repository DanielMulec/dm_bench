import { describe, expect, it } from "vitest";
import { failuresOf, hello, showing } from "./views.ts";
import type { InASession } from "./with-host.ts";
import type { SessionView } from "@dm-bench/contract";
import { viewWhen } from "./steps.ts";
import { withSession } from "./with-host.ts";

/* An interrupt that fails after its stop has already ended in another way: the turn ended by
   itself, or the process ended. Whatever the Session does by then (no turn, a new turn, no
   process), the failure is not lost: a failure item says that the interrupt of an earlier stop
   failed, and nothing else changes. */

const lateWords = "The interrupt of an earlier stop failed: injected failure 1 (interrupt, later)";

const showsTheLateFailure = (view: SessionView): boolean => failuresOf(view).includes(lateWords);

/* A turn runs and the Client stops it with an interrupt that fails only when the test lets it;
   gives the stop's answer to come, which the stop's interrupt alone does not give. */
const stoppedWithALateInterrupt = async ({
  client,
  sessionId,
  standIn,
}: InASession): Promise<{ readonly stopped: Readonly<Promise<unknown>> }> => {
  standIn.failNext("interrupt", "later");
  await client.request("sendPrompt", { prompt: hello, sessionId });

  const stopped = client.request("stopTurn", { sessionId });

  await viewWhen(client, sessionId, showing("stopping"));

  return { stopped };
};

/* The stop of a turn, which `meanwhile` ends in another way; then its interrupt fails, and the
   Client sees it. */
const failsLate = async (
  session: InASession,
  meanwhile: () => Promise<void>,
): Promise<{ readonly failures: readonly string[]; readonly state: string }> => {
  const { client, sessionId, standIn } = session;

  const { stopped } = await stoppedWithALateInterrupt(session);

  await meanwhile();
  await stopped;
  standIn.last(sessionId).rejectInterrupts();

  const view = await viewWhen(client, sessionId, showsTheLateFailure);

  await client.close();

  return { failures: failuresOf(view), state: view.state };
};

// The process does something that ends the stop, and the Client sees the Session ready.
const andReady = async (
  { client, sessionId, standIn }: InASession,
  does: (process: Process) => void,
): Promise<void> => {
  does(standIn.last(sessionId));
  await viewWhen(client, sessionId, showing("ready"));
};

const unanswering = { behaviour: { onClose: "end", onInterrupt: "nothing" } } as const;

type Process = ReturnType<InASession["standIn"]["last"]>;

const turnEnds = (process: Process): void => {
  process.endTurn();
};

// The process ends the stop's turn by itself, or ends altogether, before the interrupt fails.
const endings = [
  {
    does: turnEnds,
    failures: [lateWords],
    when: "while no turn runs: a failure item, and the Session stays ready",
  },
  {
    does: (process: Process): void => {
      process.end();
    },
    failures: ["The Harness's process ended.", lateWords],
    when: "after its process ended: a failure item besides the end's, and the Session stays free",
  },
] as const;

describe("an interrupt that fails after its stop ended in another way", () => {
  it.each(endings)("$when", async ({ does, failures }) => {
    expect.hasAssertions();

    const { seen } = await withSession(async (session) => {
      const failed = await failsLate(session, async () => {
        await andReady(session, does);
      });

      return failed;
    }, unanswering);

    expect(seen).toStrictEqual({ failures, state: "ready" });
  });

  it("while the next turn runs: a failure item, and the turn runs on", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async (session) => {
      const { client, sessionId } = session;

      const failed = await failsLate(session, async () => {
        await andReady(session, turnEnds);
        await client.request("sendPrompt", { prompt: hello, sessionId });
      });

      return failed;
    }, unanswering);

    expect(seen).toStrictEqual({ failures: [lateWords], state: "running" });
  });
});
