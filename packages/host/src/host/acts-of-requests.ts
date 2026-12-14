import type { HostActs, HostHands, HostOccurrences, Link, RequestMessage } from "./hands.ts";
import type { Reply, SessionOccurrence } from "#host/sessions/hands.ts";
import type { MethodName } from "@dm-bench/contract";

/* The acts of the cells for what a Client asks of the Host, and for the events of a Session that
   reach the Host. docs/host-lifecycle.md says what each does. */

type SessionMethod = "answerPermission" | "sendPrompt" | "stopTurn";

type Requests = {
  readonly [Method in MethodName]: Extract<RequestMessage, { readonly method: Method }>;
};

// A request about one Session, and the event it becomes for that Session.
interface ToSession<Method extends SessionMethod> {
  readonly connection: Link;
  readonly occurrence: (reply: Reply<Method>) => SessionOccurrence;
  readonly request: { readonly id: string; readonly params: { readonly sessionId: string } };
}

const toSession = <Method extends SessionMethod>(
  host: HostHands,
  { connection, occurrence, request }: ToSession<Method>,
): void => {
  const reply = host.reply<Method>(connection, request.id);
  const session = host.session(request.params.sessionId);

  if (session === "unknownSession") {
    reply.fail("unknownSession", `There is no Session ${request.params.sessionId}.`);
  } else {
    session.take(occurrence(reply));
  }
};

type Handlers = {
  readonly [Method in MethodName]: (
    host: HostHands,
    connection: Link,
    request: Requests[Method],
  ) => void;
};

const handlers: Handlers = {
  addProject: (host, connection, { id, params }) => {
    host.reply<"addProject">(connection, id).ok({ projectId: host.newProject(params.path) });
  },
  answerPermission: (host, connection, request) => {
    toSession(host, {
      connection,
      occurrence: (reply) => ({
        event: "answer",
        payload: {
          decision: request.params.answer.decision,
          reply,
          requestId: request.params.requestId,
        },
      }),
      request,
    });
  },
  sendPrompt: (host, connection, request) => {
    toSession(host, {
      connection,
      occurrence: (reply) => ({
        event: "prompt",
        payload: { prompt: request.params.prompt, reply },
      }),
      request,
    });
  },
  startSession: (host, connection, { id, params }) => {
    const reply = host.reply<"startSession">(connection, id);
    const started = host.newSession(params.projectId);

    if (started.ok) {
      reply.ok({ sessionId: started.value });
    } else {
      reply.fail(started.failure.code, started.failure.message);
    }
  },
  stopTurn: (host, connection, request) => {
    toSession(host, {
      connection,
      occurrence: (reply) => ({ event: "stopTurn", payload: { reply } }),
      request,
    });
  },
};

const handle = <Method extends MethodName>(
  host: HostHands,
  connection: Link,
  request: Requests[Method] & { readonly method: Method },
): void => {
  handlers[request.method](host, connection, request);
};

// An event of one Session goes to that Session's table.
const routeToSession = (
  _host: HostHands,
  { payload: { occurrence, session } }: HostOccurrences["forSession"],
): "stays" => {
  session.take(occurrence);

  return "stays";
};

const requestActs: Pick<
  HostActs,
  | "answerStopping"
  | "dropAfterStop"
  | "handleRequest"
  | "routeAttach"
  | "routeSessionEvent"
  | "routeSessionEventUnseen"
> = {
  answerStopping: (_host, { payload: { connection, message } }) => {
    connection.respond({
      failure: { code: "hostStopping", message: "The Host is stopping." },
      id: message.id,
      kind: "response",
      ok: false,
    });

    return "stays";
  },
  dropAfterStop: () => "stays",
  handleRequest: (host, { payload: { connection, message } }) => {
    handle(host, connection, message);

    return "stays";
  },
  routeAttach: (host, { payload: { connection, message } }) => {
    const session = host.session(message.sessionId);

    if (session === "unknownSession") {
      connection.respond({
        failure: { code: "unknownSession", message: `There is no Session ${message.sessionId}.` },
        id: message.id,
        kind: "response",
        ok: false,
      });
    } else {
      connection.attachTo(message.sessionId, () => {
        session.take({ event: "detach", payload: { watcher: connection } });
      });
      session.take({ event: "attach", payload: { attachId: message.id, watcher: connection } });
    }

    return "stays";
  },
  routeSessionEvent: routeToSession,
  // The Session itself asks the Host's phase whether a failure it shows can still be seen.
  routeSessionEventUnseen: routeToSession,
};

export { requestActs };
