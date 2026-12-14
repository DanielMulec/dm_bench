import { describe, expect, it } from "vitest";
import { readHostMessage, smallestMessageLimit, writeMessage } from "@dm-bench/contract";
import type { RawClient } from "./raw-client.ts";
import type { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import type { TestClient } from "#test/test-client/test-client.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { openRawClient } from "./raw-client.ts";
import { showing } from "./views.ts";
import { valueOf } from "./steps.ts";
import { withTurn } from "./with-host.ts";

/* A Session whose state is far larger than the message limit: a long answer and a permission
   request with a large input. Bringing a Client up to date needs no message above the limit, and
   a Client that attaches late sees the same Session as one that was there from the start. */

// The smallest limit the contract cuts to, so that a state of a few hundred kilobytes is large.
const limit = smallestMessageLimit;

const piecesOfText = 40;

// Each piece is larger than the limit, so that it, too, must be cut.
const pieceLength = 5000;

const inputLength = 30_000;

const encoder = new TextEncoder();

// What a raw client read up to the last part of the snapshot of its attach.
interface Read {
  readonly frames: number;
  readonly largest: number;
}

const none = 0;

const oneMore = 1;

const nothingRead: Read = { frames: none, largest: none };

// Reads frames until the last part of the snapshot, and counts them and the largest one's bytes.
const readSnapshot = async (raw: Readonly<RawClient>, before: Read): Promise<Read> => {
  const text = await raw.next();
  const message = readHostMessage(text);

  const read = {
    frames: before.frames + oneMore,
    largest: Math.max(before.largest, encoder.encode(text).byteLength),
  };

  if (message.ok && message.value.kind === "snapshot" && message.value.last) {
    return read;
  }

  const rest = await readSnapshot(raw, read);

  return rest;
};

// The Harness answers with many long pieces of text, then asks with a large input.
const fill = (process: ReturnType<StandIn["last"]>): void => {
  for (const index of Array.from({ length: piecesOfText }, (_unused, at) => at)) {
    process.piece(`${index}`.padEnd(pieceLength, "x"));
  }

  process.ask("Write", { content: "y".repeat(inputLength) });
};

// A raw client attaches and reads its snapshot; then a test Client attaches and gives its view.
const attachLate = async (
  url: string,
  sessionId: string,
): Promise<{ readonly late: ReturnType<TestClient["view"]>; readonly read: Read }> => {
  const raw = await openRawClient(url);

  raw.send(writeMessage({ id: "late", kind: "attach", sessionId }));

  const read = await readSnapshot(raw, nothingRead);
  const client = await connectTestClient(url);

  valueOf(await client.attach(sessionId));

  const late = client.view(sessionId);

  await Promise.all([client.close(), raw.close()]);

  return { late, read };
};

describe("a Session whose state is far larger than the message limit", () => {
  it("brings a Client up to date in parts within the limit, and a late Client sees what an early one saw", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(
      async ({ client, host, sessionId, standIn }) => {
        fill(standIn.last(sessionId));

        const early = await client.waitForView(sessionId, showing("waitingForAnswer"));
        const { late, read } = await attachLate(host.url, sessionId);

        await client.close();

        return {
          early,
          late,
          manyParts: read.frames > piecesOfText,
          withinLimit: read.largest <= limit,
        };
      },
      { limits: { message: limit } },
    );

    expect(seen).toStrictEqual({
      early: seen.early,
      late: { ok: true, value: seen.early },
      manyParts: true,
      withinLimit: true,
    });
  });
});
