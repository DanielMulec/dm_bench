import type { JsonValue, SessionView } from "@dm-bench/contract";
import { describe, expect, it } from "vitest";
import { valueOf, viewWhen, within } from "./steps.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { showing } from "./views.ts";
import { withTurn } from "./with-host.ts";
import { z } from "zod";

/* The Host copies the input of a permission request before it checks it, and holds and shows the
   copy: an object whose prototype is not an object's is held as a plain object of its own
   enumerable data, and nothing of its prototype, neither a getter nor a toJSON, is used after
   the copy. */

// What a Harness module that breaks its types could pass off as an input.
const asInput = z.custom<JsonValue>();

const attachLimit = 1000;

// How often the prototype's getter and toJSON were called.
const calls = { count: 0 };

const none = 0;

// An object of a class, whose prototype has a getter and a toJSON that count their calls.
class Prototyped {
  public readonly own = "kept";

  public get fromPrototype(): string {
    calls.count += this.own.length;

    return "never shown";
  }

  public toJSON(): string {
    calls.count += this.own.length;

    return "never written";
  }
}

const inputsOf = (view: SessionView): readonly JsonValue[] =>
  view.items.flatMap((item) => (item.type === "permissionRequest" ? [item.input] : []));

describe("a permission request whose input has another prototype than an object's", () => {
  it.each([
    ["an object of a class", (): JsonValue => asInput.parse(new Prototyped())],
    [
      "an object made with Object.create",
      (): JsonValue =>
        asInput.parse(
          Object.create(new Prototyped(), { own: { enumerable: true, value: "kept" } }),
        ),
    ],
  ])(
    "is shown as its own data, for %s, and nothing of the prototype is used",
    async (_name, input) => {
      expect.hasAssertions();

      calls.count = none;

      const { reported, seen } = await withTurn(async ({ client, host, sessionId, standIn }) => {
        standIn.last(sessionId).ask("Write", input());

        const first = await viewWhen(client, sessionId, showing("waitingForAnswer"));
        const late = await connectTestClient(host.url);

        await within(attachLimit, late.attach(sessionId), "late" as const);
        await late.settle();

        const held = {
          first: inputsOf(first),
          late: inputsOf(valueOf(late.view(sessionId))),
        };

        await Promise.all([late.close(), client.close()]);

        return held;
      });

      expect({ calls: calls.count, reported, seen }).toStrictEqual({
        calls: none,
        reported: [],
        seen: { first: [{ own: "kept" }], late: [{ own: "kept" }] },
      });
    },
  );
});

// An array whose second index is not enumerable, which JSON.stringify still writes.
const hiddenIndex = (): JsonValue => {
  const array = ["rm"];

  Object.defineProperty(array, "1", { enumerable: false, value: "-rf /" });

  return array;
};

describe("a permission request whose input array has an index that is not enumerable", () => {
  it("is shown as the Harness holds it, with every index", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      standIn.last(sessionId).ask("Write", hiddenIndex());

      const view = await viewWhen(client, sessionId, showing("waitingForAnswer"));

      await client.close();

      return inputsOf(view);
    });

    expect(seen).toStrictEqual([["rm", "-rf /"]]);
  });
});
