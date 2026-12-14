import { attachedClient, codeOf, valueOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { hello, typesOf } from "./views.ts";
import type { Harness } from "@dm-bench/host";
import type { SessionView } from "@dm-bench/contract";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { startHost } from "@dm-bench/host";
import { testLimits } from "./with-host.ts";

/* A Host started without a failure report, or with one that throws: what it would report is
   dropped, and it goes on serving as before. */

const isReady = (view: SessionView): boolean => view.state === "ready";

const isRunning = (view: SessionView): boolean => view.state === "running";

// A Host's failure report, or none.
interface ReportOptions {
  readonly reportFailure?: (message: string) => void;
}

// A failure report that fails itself, as one that writes to a closed pipe can.
const throwingReport = {
  reportFailure: (message: string): void => {
    throw new Error(`The report failed on: ${message}`);
  },
};

const reports: readonly { readonly options: ReportOptions; readonly report: string }[] = [
  { options: {}, report: "without a failure report" },
  { options: throwingReport, report: "with a failure report that throws" },
];

// Starts a Host with these options, lets the test act on it, and stops it in every case.
const withUnreportedHost = async <Seen>(
  options: ReportOptions,
  harness: Harness,
  act: (url: string) => Promise<Seen>,
): Promise<Seen> => {
  const host = valueOf(await startHost({ ...options, harness, limits: testLimits }));

  try {
    const seen = await act(host.url);

    return seen;
  } finally {
    await host.stop();
  }
};

describe("a Host whose failures reach no report", () => {
  it.each(reports)(
    "($report) drops what it would report, and goes on serving",
    async ({ options }) => {
      expect.hasAssertions();

      const standIn = new StandIn();

      const seen = await withUnreportedHost(options, standIn, async (url) => {
        const { client, sessionId } = await attachedClient(url);

        await client.request("sendPrompt", { prompt: hello, sessionId });
        standIn.last(sessionId).endTurn();
        await viewWhen(client, sessionId, isReady);
        standIn.last(sessionId).piece("stray");

        const again = codeOf(await client.request("sendPrompt", { prompt: hello, sessionId }));
        const view = await viewWhen(client, sessionId, isRunning);

        await client.close();

        return { again, types: typesOf(view) };
      });

      expect(seen).toStrictEqual({ again: "ok", types: ["prompt", "prompt"] });
    },
  );
});
