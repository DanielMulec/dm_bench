import { describe, expect, it } from "vitest";
import { connectTestClient } from "./test-client.ts";
import { startScriptedPeer } from "./scripted-peer.ts";

describe("a request and its response", () => {
  it("resolve a request with the value of the response that carries its id", async () => {
    expect.hasAssertions();

    const peer = await startScriptedPeer((message) => [
      JSON.stringify({
        id: message.id,
        kind: "response",
        ok: true,
        value: { sessionId: "session-1" },
      }),
    ]);

    const client = await connectTestClient(peer.url);

    const result = await client.request("startSession", { projectId: "project-1" });

    await client.close();
    await peer.stop();

    expect(result).toStrictEqual({ ok: true, value: { sessionId: "session-1" } });
  });
});
