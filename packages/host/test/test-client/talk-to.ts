import type { Script, ScriptedPeer } from "./scripted-peer.ts";
import type { TestClient } from "./test-client.ts";
import { connectTestClient } from "./test-client.ts";
import { startScriptedPeer } from "./scripted-peer.ts";

/* Connects a test Client to a scripted peer, lets the test act, and closes both afterwards. The
   test Client's close fails when the peer sent something it refused and the test did not take. */
const talkTo = async <Seen>(
  script: Script,
  act: (client: TestClient, peer: ScriptedPeer) => Promise<Seen>,
): Promise<Seen> => {
  const peer = await startScriptedPeer(script);

  try {
    const client = await connectTestClient(peer.url);

    try {
      return await act(client, peer);
    } finally {
      await client.close();
    }
  } finally {
    await peer.stop();
  }
};

export { talkTo };
