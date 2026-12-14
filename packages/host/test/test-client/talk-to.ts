import type { Script, ScriptedPeer } from "./scripted-peer.ts";
import type { TestClient } from "./test-client.ts";
import { connectTestClient } from "./test-client.ts";
import { startScriptedPeer } from "./scripted-peer.ts";

/* Connects a test Client to a scripted peer, lets the test act, and closes both afterwards. The
   test Client's close fails when the peer sent something it refused and the test did not take.
   When the act fails, its own failure is the one the test sees, whatever the closes do after it
   (E6). */

type Outcome<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly error: unknown; readonly ok: false };

const outcomeOf = async <Value>(work: Readonly<Promise<Value>>): Promise<Outcome<Value>> => {
  try {
    const value = await work;

    return { ok: true, value };
  } catch (error) {
    return { error, ok: false };
  }
};

// The value of what was done, or the first failure: the work's own, then the cleanup's.
const valueOrFirstFailure = <Value>(done: Outcome<Value>, cleanup: Outcome<unknown>): Value => {
  if (!done.ok) {
    throw done.error;
  }

  if (!cleanup.ok) {
    throw cleanup.error;
  }

  return done.value;
};

const talkTo = async <Seen>(
  script: Script,
  act: (client: TestClient, peer: ScriptedPeer) => Promise<Seen>,
): Promise<Seen> => {
  const peer = await startScriptedPeer(script);

  const talking = async (): Promise<Seen> => {
    const client = await connectTestClient(peer.url);
    const seen = await outcomeOf(act(client, peer));

    return valueOrFirstFailure(seen, await outcomeOf(client.close()));
  };

  const talked = await outcomeOf(talking());

  return valueOrFirstFailure(talked, await outcomeOf(peer.stop()));
};

export { talkTo };
