import type { Answer, Knock } from "./knock.ts";
import { describe, expect, it } from "vitest";
import type { RunningHost } from "@dm-bench/host";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { knock } from "./knock.ts";
import { withHost } from "./with-host.ts";

/* Who may open a WebSocket to the Host: a Client with the token of this launch, from no Origin or
   an allowed one. Everything else is refused at the HTTP upgrade, with a status and a body that
   says why, and never becomes a connection. */

const withoutToken = (host: RunningHost): string => `ws://127.0.0.1:${host.port}/`;

const withToken = (host: RunningHost, token: string): string =>
  `ws://127.0.0.1:${host.port}/?token=${encodeURIComponent(token)}`;

// Knocks at the Host at the address made for it, and gives the answer.
const knocking =
  (url: (host: RunningHost) => string, how: Knock = {}) =>
  async (host: RunningHost): Promise<Answer> => {
    const answer = await knock(url(host), how);

    return answer;
  };

const launchUrl = (host: RunningHost): string => host.url;

const tokenNotValid = {
  answer: "refused",
  body: JSON.stringify({
    code: "tokenNotValid",
    message: "The connection needs the token of this launch of the Host.",
  }),
  status: 401,
};

describe("the token of a launch", () => {
  it("lets in a Client that brings it and no Origin", async () => {
    expect.hasAssertions();

    const { seen } = await withHost({ harness: new StandIn() }, knocking(launchUrl));

    expect(seen).toStrictEqual({ answer: "upgraded" });
  });

  it("lets in a Client that brings it as `?token=` in an address it wrote itself", async () => {
    expect.hasAssertions();

    const { seen } = await withHost(
      { harness: new StandIn() },
      knocking((host) => withToken(host, host.token)),
    );

    expect(seen).toStrictEqual({ answer: "upgraded" });
  });

  it("refuses a connection without a token with 401 and tokenNotValid", async () => {
    expect.hasAssertions();

    const { seen } = await withHost({ harness: new StandIn() }, knocking(withoutToken));

    expect(seen).toStrictEqual(tokenNotValid);
  });

  it("refuses a wrong token the same way", async () => {
    expect.hasAssertions();

    const { seen } = await withHost(
      { harness: new StandIn() },
      knocking((host) => withToken(host, `${host.token}x`)),
    );

    expect(seen).toStrictEqual(tokenNotValid);
  });

  it("is new at every start, so that the token of another launch is refused", async () => {
    expect.hasAssertions();

    const first = await withHost({ harness: new StandIn() }, knocking(launchUrl));

    const second = await withHost(
      { harness: new StandIn() },
      knocking((host) => withToken(host, first.token)),
    );

    expect({ answer: second.seen, differs: second.token !== first.token }).toStrictEqual({
      answer: tokenNotValid,
      differs: true,
    });
  });
});

describe("the Origin of a connection", () => {
  it("refuses a page of another Origin with 403, before it looks at the token", async () => {
    expect.hasAssertions();

    const { seen } = await withHost({ harness: new StandIn() }, async (host) => ({
      withToken: await knock(host.url, { origin: "https://example.com" }),
      withoutToken: await knock(withoutToken(host), { origin: "https://example.com" }),
    }));

    const originNotAllowed = {
      answer: "refused",
      body: JSON.stringify({
        code: "originNotAllowed",
        message: "A connection from https://example.com is not allowed.",
      }),
      status: 403,
    };

    expect(seen).toStrictEqual({ withToken: originNotAllowed, withoutToken: originNotAllowed });
  });

  it("lets in a page of an allowed Origin that brings the token", async () => {
    expect.hasAssertions();

    const { seen } = await withHost(
      { allowedOrigins: ["http://localhost:5173"], harness: new StandIn() },
      knocking(launchUrl, { origin: "http://localhost:5173" }),
    );

    expect(seen).toStrictEqual({ answer: "upgraded" });
  });
});

describe("a request that is not a WebSocket", () => {
  it("is answered with 426: the Host speaks only WebSocket", async () => {
    expect.hasAssertions();

    const { seen } = await withHost(
      { harness: new StandIn() },
      knocking(launchUrl, { plain: true }),
    );

    expect(seen).toStrictEqual({
      answer: "refused",
      body: JSON.stringify({ code: "upgradeRequired", message: "The Host speaks only WebSocket." }),
      status: 426,
    });
  });

  it("names the protocol it speaks in the answer's Upgrade header, as HTTP asks of a 426", async () => {
    expect.hasAssertions();

    const { seen } = await withHost({ harness: new StandIn() }, async (host: RunningHost) => {
      const response = await fetch(`http://127.0.0.1:${host.port}/`);

      await response.body?.cancel();

      return {
        connection: response.headers.get("connection"),
        status: response.status,
        upgrade: response.headers.get("upgrade"),
      };
    });

    expect(seen).toStrictEqual({ connection: "Upgrade", status: 426, upgrade: "websocket" });
  });
});
