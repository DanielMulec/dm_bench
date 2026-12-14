import { describe, expect, it } from "vitest";
import type { InASession } from "./with-host.ts";
import type { SessionView } from "@dm-bench/contract";
import { allocatedBytesWhile } from "#test/allocated-bytes.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { valueOf } from "./steps.ts";
import { withTurn } from "./with-host.ts";

/* The work of the Host and its Client on the path of the spec's speed limits, as a Session grows
   (CODING_STANDARDS.md, "Growth is stated"). Each test counts the bytes allocated for a Session
   and for one eight times as long: work that grows with the Session grows about eight times,
   work that grows with its square about 64 times. */

const shortSession = 250;

const growthOfSession = 8;

const longSession = shortSession * growthOfSession;

const mostGrowth = 20;

// Pieces of text that a long conversation gets, the same number however long it is.
const pieces = 200;

// Work that does not grow with the conversation stays about the same; noise is allowed for.
const mostChange = 3;

const none = 0;

// Each piece is one character, so that the text's length counts the pieces.
const piece = "x";

const lengthOf = (view: SessionView): number =>
  view.items.reduce((sum, item) => sum + (item.type === "text" ? item.text.length : none), none);

// The Harness asks this many times in the turn, so that the Session holds as many items.
const askedMany = async (
  { client, sessionId, standIn }: InASession,
  count: number,
): Promise<void> => {
  const process = standIn.last(sessionId);

  for (const index of Array.from({ length: count }, (_unused, at) => at)) {
    process.ask("Write", { index });
  }

  await client.waitForView(sessionId, (view) => view.items.length > count);
};

// The bytes allocated while a new Client attaches to a Session of this many items.
const attachTo = async (count: number): Promise<number> => {
  const { seen } = await withTurn(async (session) => {
    await askedMany(session, count);

    const late = await connectTestClient(session.host.url);

    const bytes = await allocatedBytesWhile(async () => {
      valueOf(await late.attach(session.sessionId));
    });

    await Promise.all([late.close(), session.client.close()]);

    return bytes;
  });

  return seen;
};

// The bytes allocated while a conversation of this many items gets its pieces of text.
const piecesInto = async (count: number): Promise<number> => {
  const { seen } = await withTurn(async (session) => {
    await askedMany(session, count);

    const process = session.standIn.last(session.sessionId);

    const bytes = await allocatedBytesWhile(async () => {
      for (const text of Array.from({ length: pieces }, () => piece)) {
        process.piece(text);
      }

      await session.client.waitForView(session.sessionId, (view) => lengthOf(view) === pieces);
    });

    await session.client.close();

    return bytes;
  });

  return seen;
};

describe("the work of bringing a new Client up to date, as the Session grows", () => {
  it("grows with the Session's items", async () => {
    expect.hasAssertions();

    await attachTo(shortSession);

    const short = await attachTo(shortSession);
    const long = await attachTo(longSession);

    expect(long / short).toBeLessThan(mostGrowth);
  });
});

describe("the work of a piece of text, as the conversation grows", () => {
  it("does not grow with the conversation", async () => {
    expect.hasAssertions();

    await piecesInto(shortSession);

    const short = await piecesInto(shortSession);
    const long = await piecesInto(longSession);

    expect(long / short).toBeLessThan(mostChange);
  });
});
