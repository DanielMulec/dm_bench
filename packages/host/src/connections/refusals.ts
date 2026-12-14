import type { HttpRefusal } from "./gate.ts";

/* How the Host answers what it does not let in: an HTTP status and a small JSON body with a code
   and plain words, so that a program that connects by hand can read why. A WebSocket client in a
   browser or in Node is only told that the connection failed. */

const upgradeRequired = 426;

const serviceUnavailable = 503;

const bodyOf = ({ code, message }: HttpRefusal): string => JSON.stringify({ code, message });

// The whole HTTP response that refuses an upgrade; the socket is ended after it.
const refusalText = (refusal: HttpRefusal): string => {
  const body = bodyOf(refusal);

  const head = [
    `HTTP/1.1 ${refusal.status} ${refusal.statusText}`,
    "Connection: close",
    "Content-Type: application/json",
    `Content-Length: ${Buffer.byteLength(body)}`,
  ];

  return `${head.join("\r\n")}\r\n\r\n${body}`;
};

const stoppingRefusal: HttpRefusal = {
  code: "hostStopping",
  message: "The Host is stopping.",
  status: serviceUnavailable,
  statusText: "Service Unavailable",
};

// The Host speaks only WebSocket; a plain HTTP request is told so.
const plainRequestRefusal: HttpRefusal = {
  code: "upgradeRequired",
  message: "The Host speaks only WebSocket.",
  status: upgradeRequired,
  statusText: "Upgrade Required",
};

export { bodyOf, plainRequestRefusal, refusalText, stoppingRefusal };
