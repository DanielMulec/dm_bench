import type { HostActs } from "./hands.ts";

/* The acts of the cells for the Host's stop, and for events that cannot come in a phase.
   docs/host-lifecycle.md says what each does. */

const stopActs: Pick<
  HostActs,
  | "afterStop"
  | "beginStop"
  | "closeConnections"
  | "destroyUpgradeAfterStop"
  | "finishStop"
  | "finishWork"
  | "ignoreLate"
  | "notYet"
  | "sameStop"
> = {
  afterStop: (host, { event }) => {
    host.report(`The Host had stopped when ${event} came.`);

    return "stays";
  },
  beginStop: (host) => {
    host.beginStop();

    return "closingSessions";
  },
  closeConnections: (host) => {
    host.closeConnections();

    return "closingConnections";
  },
  destroyUpgradeAfterStop: (host, { event, payload }) => {
    payload.destroy();
    host.report(`The Host had stopped when ${event} came.`);

    return "stays";
  },
  finishStop: (host, { payload }) => {
    host.finish(payload.unsettled);

    return "stopped";
  },
  finishWork: (host) => {
    host.cutOffTheRest();

    return "finishingWork";
  },
  ignoreLate: () => "stays",
  notYet: (host, { event }) => {
    host.report(`${event} came before its step of the stop had begun.`);

    return "stays";
  },
  sameStop: () => "stays",
};

export { stopActs };
