import type { Item, SessionView } from "@dm-bench/contract";
import { attachedClient, codeOf, valueOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { hello, showing } from "./views.ts";
import { withHost, withSession, withTurn } from "./with-host.ts";
import type { RunningHost } from "@dm-bench/host";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { isDeepStrictEqual } from "node:util";
import { turnEnded } from "./scenes.ts";

/* A turn: a prompt goes to the Session's Harness process, which the first prompt opens; the
   pieces of the answer appear as one text item while they come; the turn's end completes it.
   One process serves every turn of its Session. */

const again = [{ text: "Again", type: "text" }] as const;

// The index of the last item.
const last = -1;

// A prompt and a failure; a prompt, a text and a failure.
const twoItems = 2;

const threeItems = 3;

// Ready again, with this many items.
const readyWith =
  (count: number) =>
  (view: SessionView): boolean =>
    view.state === "ready" && view.items.length === count;

const textOf = (text: string, complete: boolean): Item => ({
  complete,
  itemId: "item-1",
  position: 1,
  text,
  type: "text",
});

describe("a prompt", () => {
  it("opens a process for its Session, goes into the conversation, and sets the Session running", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ client, sessionId, standIn }) => {
      const sent = await client.request("sendPrompt", { prompt: hello, sessionId });
      const view = await viewWhen(client, sessionId, showing("running"));
      const process = standIn.last(sessionId);

      await client.close();

      return {
        items: view.items,
        place: process.place.sessionId === sessionId,
        prompts: process.prompts,
        sent,
      };
    });

    expect(seen).toStrictEqual({
      items: [{ content: hello, itemId: "item-0", position: 0, type: "prompt" }],
      place: true,
      prompts: [hello],
      sent: { ok: true, value: {} },
    });
  });

  it("is refused with sessionBusy while a turn runs, and changes nothing", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      await client.settle();

      const before = valueOf(client.view(sessionId));
      const refused = await client.request("sendPrompt", { prompt: again, sessionId });

      await client.settle();

      const after = valueOf(client.view(sessionId));

      await client.close();

      return {
        prompts: standIn.last(sessionId).prompts,
        refused: codeOf(refused),
        // The view, items and state and its sequence, is as it was: the refusal sent no event.
        unchanged: isDeepStrictEqual(after, before),
      };
    });

    expect(seen).toStrictEqual({ prompts: [hello], refused: "sessionBusy", unchanged: true });
  });
});

describe("a prompt to a Session that does not exist", () => {
  it("is refused with unknownSession", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ client }) => {
      const refused = await client.request("sendPrompt", {
        prompt: hello,
        sessionId: "session-none",
      });

      await client.close();

      return refused;
    });

    expect(seen).toStrictEqual({
      failure: { code: "unknownSession", message: "There is no Session session-none." },
      ok: false,
    });
  });
});

describe("the pieces of an answer", () => {
  it("appear as one text item while they come, which the end of the turn completes", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      standIn.last(sessionId).piece("Hel");
      standIn.last(sessionId).piece("lo!");

      const streaming = await viewWhen(client, sessionId, (view) =>
        isDeepStrictEqual(view.items.at(last), textOf("Hello!", false)),
      );

      standIn.last(sessionId).endTurn();

      const ended = await viewWhen(client, sessionId, showing("ready"));

      await client.close();

      return {
        ended: ended.items.at(last),
        streaming: { item: streaming.items.at(last), state: streaming.state },
      };
    });

    expect(seen).toStrictEqual({
      ended: textOf("Hello!", true),
      streaming: { item: textOf("Hello!", false), state: "running" },
    });
  });

  it("of a turn that ends with a failure are followed by a failure item", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      standIn.last(sessionId).piece("Half");
      standIn.last(sessionId).endTurn("The model is overloaded.");

      const view = await viewWhen(client, sessionId, readyWith(threeItems));

      await client.close();

      const [, ...answer] = view.items;

      return { items: answer, state: view.state };
    });

    expect(seen).toStrictEqual({
      items: [
        textOf("Half", true),
        { itemId: "item-2", message: "The model is overloaded.", position: 2, type: "failure" },
      ],
      state: "ready",
    });
  });
});

describe("one process per Session", () => {
  it("takes every prompt of its Session, turn after turn", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, sessionId, standIn } = session;

      await turnEnded(session);

      const second = await client.request("sendPrompt", { prompt: again, sessionId });

      await client.close();

      return {
        processes: standIn.processes.length,
        prompts: standIn.last(sessionId).prompts,
        second,
      };
    });

    expect(seen).toStrictEqual({
      processes: 1,
      prompts: [hello, again],
      second: { ok: true, value: {} },
    });
  });

  it("is opened for each Session of its own", async () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    const { seen } = await withHost({ harness: standIn }, async (host: RunningHost) => {
      const first = await attachedClient(host.url);
      const second = await attachedClient(host.url);

      await first.client.request("sendPrompt", { prompt: hello, sessionId: first.sessionId });
      await second.client.request("sendPrompt", { prompt: again, sessionId: second.sessionId });
      await first.client.close();
      await second.client.close();

      return {
        first: standIn.last(first.sessionId).prompts,
        processes: standIn.processes.length,
        second: standIn.last(second.sessionId).prompts,
      };
    });

    expect(seen).toStrictEqual({ first: [hello], processes: 2, second: [again] });
  });
});

describe("a process that ends", () => {
  it("unasked leaves a failure item, and the next prompt opens a new one", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      standIn.last(sessionId).end("Killed by the system.");

      const ended = await viewWhen(client, sessionId, readyWith(twoItems));
      const next = await client.request("sendPrompt", { prompt: again, sessionId });

      await client.close();

      return { failure: ended.items.at(last), next, processes: standIn.processes.length };
    });

    expect(seen).toStrictEqual({
      failure: {
        itemId: "item-1",
        message: "The Harness's process ended: Killed by the system.",
        position: 1,
        type: "failure",
      },
      next: { ok: true, value: {} },
      processes: 2,
    });
  });
});
