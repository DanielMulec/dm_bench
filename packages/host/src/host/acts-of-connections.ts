import type { HostActs } from "./hands.ts";
import { judgeRequest } from "#host/connections/gate.ts";
import { stoppingRefusal } from "#host/connections/refusals.ts";

/* The acts of the cells for connections: the upgrade, frames the Host refuses, a connection that
   breaks or closes, and the heartbeat. docs/host-lifecycle.md says what each does. */

// Two pings in a row without an answer: the connection is treated as gone.
const missesAllowed = 2;

const connectionActs: Pick<
  HostActs,
  | "answerUpgradeRequired"
  | "connectionBroke"
  | "dropClosingConnection"
  | "dropConnection"
  | "gateUpgrade"
  | "ignoreTick"
  | "markAlive"
  | "pingOrCut"
  | "refuseDuplicateId"
  | "refuseFrame"
  | "refuseUpgradeStopping"
  | "reportServerError"
> = {
  answerUpgradeRequired: (_host, { payload }) => {
    payload.answer();

    return "stays";
  },
  connectionBroke: () => "stays",
  dropClosingConnection: (host, { payload }) => {
    host.drop(payload.connection);

    if (host.countClosed()) {
      host.raise({ event: "connectionsClosed", payload: { mark: "none" } });
    }

    return "stays";
  },
  dropConnection: (host, { payload }) => {
    host.drop(payload.connection);

    return "stays";
  },
  gateUpgrade: (host, { payload }) => {
    const judgement = judgeRequest(host.door, payload.knock);

    if (judgement === "let in") {
      host.adopt(payload);
    } else {
      payload.refuse(judgement);
    }

    return "stays";
  },
  ignoreTick: () => "stays",
  markAlive: (_host, { payload }) => {
    payload.connection.answered();

    return "stays";
  },
  pingOrCut: (host, { payload }) => {
    if (payload.late) {
      return "stays";
    }

    for (const connection of host.connections()) {
      if (connection.unanswered >= missesAllowed) {
        connection.cutOff();
      } else {
        connection.ping();
      }
    }

    return "stays";
  },
  refuseDuplicateId: (_host, { payload }) => {
    payload.connection.refuse({
      failure: {
        code: "invalidMessage",
        message: `The id ${payload.id} belongs to a request still open on this connection.`,
      },
    });

    return "stays";
  },
  refuseFrame: (_host, { payload }) => {
    payload.connection.refuse(payload.refusal);

    return "stays";
  },
  refuseUpgradeStopping: (_host, { payload }) => {
    payload.refuse(stoppingRefusal);

    return "stays";
  },
  reportServerError: (host, { payload }) => {
    host.report(`The Host's server reported an error: ${payload.reason}`);

    return "stays";
  },
};

export { connectionActs };
