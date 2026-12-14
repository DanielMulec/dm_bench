import { on } from "node:events";

/* What Node's server or the WebSocket library hands the Host, as one stream that ends only when
   the source closes, after every arrival that came before its close. A stream of the source's own
   events (Node's `events.on`) would also end at the source's 'error', and nothing more of it
   would be read for the rest of the Host's run; and an 'error' without a listener ends the
   program. So each kind of arrival the Host listens to, also an 'error', is first put into one
   EventTarget of its own, in the order it came, and that EventTarget reports no error: the
   listeners stay for the whole life of the source. Each item is the arrival's kind and what the
   source handed over with it. */

// A source of arrivals as far as the Host needs it: it can be listened to.
interface Source {
  readonly on: (kind: string, listener: (...handed: readonly unknown[]) => void) => void;
}

const arrivalsUntilClose = (
  source: Readonly<Source>,
  kinds: readonly string[],
): AsyncIterable<unknown> => {
  const arrivals = new EventTarget();

  for (const kind of kinds) {
    source.on(kind, (...handed: readonly unknown[]) => {
      arrivals.dispatchEvent(new MessageEvent("arrival", { data: { handed, kind } }));
    });
  }

  source.on("close", () => {
    arrivals.dispatchEvent(new Event("closed"));
  });

  return on(arrivals, "arrival", { close: ["closed"] });
};

export { arrivalsUntilClose };
