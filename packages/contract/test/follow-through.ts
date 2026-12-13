import type { Event, Snapshot } from "@dm-bench/contract";
import { followSession, takeEvent, takeSnapshotPart, viewOf } from "@dm-bench/contract";

/* Follows a Session through the parts of a snapshot and then the given events, as a Client does
   one message at a time, and gives the view at the end, or the first refusal. */
const viewAfterParts = (
  parts: readonly Snapshot[],
  events: readonly Event[],
): ReturnType<typeof viewOf> => {
  let following: ReturnType<typeof takeEvent> = { ok: true, value: followSession() };

  for (const part of parts) {
    following = following.ok ? takeSnapshotPart(following.value, part) : following;
  }

  for (const event of events) {
    following = following.ok ? takeEvent(following.value, event) : following;
  }

  return following.ok ? viewOf(following.value) : following;
};

export { viewAfterParts };
