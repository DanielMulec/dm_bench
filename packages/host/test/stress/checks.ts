import type { JsonValue, SessionView } from "@dm-bench/contract";
import { isDeepStrictEqual } from "node:util";

/* The checks the stress test makes at the end of a run, on what it collected. Each gives what
   it found wrong, so that a failed run says all that went wrong at once. */

// The messages that no place holds, not even as a part of a longer text.
const unreported = (expected: readonly string[], places: readonly string[]): readonly string[] =>
  expected.filter((message) => !places.some((place) => place.includes(message)));

// The inputs of late asks that a view shows as a permission request: the Host showed a late ask.
const shownLateAsks = (
  lateInputs: readonly JsonValue[],
  views: readonly SessionView[],
): readonly JsonValue[] => {
  const shown = views.flatMap(({ items }) =>
    items.flatMap((item) => (item.type === "permissionRequest" ? [item.input] : [])),
  );

  return lateInputs.filter((input) =>
    shown.some((shownInput) => isDeepStrictEqual(input, shownInput)),
  );
};

/* Whether an attach failed where it may not. Every Session of a run exists from its start, so an
   attach may fail only because its connection closed, or with hostStopping once stop() was called. */
const failedAttach = ({
  code,
  stopCalled,
}: {
  readonly code: string;
  readonly stopCalled: boolean;
}): boolean => code !== "connectionClosed" && !(code === "hostStopping" && stopCalled);

// A view of a Session as one Client holds it, by the Client's name.
interface Seen {
  readonly name: string;
  readonly view: SessionView;
}

// The names of the Clients whose view differs from the observer's.
const differentViews = (observer: SessionView, others: readonly Seen[]): readonly string[] =>
  others.flatMap(({ name, view }) => (isDeepStrictEqual(view, observer) ? [] : [name]));

export { differentViews, failedAttach, shownLateAsks, unreported };

export type { Seen };
