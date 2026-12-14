import { IncomingMessage, ServerResponse } from "node:http";
import { Duplex } from "node:stream";
import type { Server } from "node:http";
import { Socket } from "node:net";
import { arrivalsUntilClose } from "./arrivals.ts";
import { describe } from "#host/described.ts";
import { z } from "zod";

/* What the Host's server hands over, as one stream that ends only when the server has closed
   (arrivals.ts): a socket it accepted, an upgrade request, a plain request, and an error of the
   listening server, which the Host reports and serves on. Node types what its events carry as
   `any`, so each arrival is checked against what Node promises it is. */

const accepted = z.tuple([z.instanceof(Socket)]).readonly();

const upgradeRequest = z
  .tuple([z.instanceof(IncomingMessage), z.instanceof(Duplex), z.instanceof(Buffer)])
  .readonly();

const plainRequest = z
  .tuple([z.instanceof(IncomingMessage), z.instanceof(ServerResponse)])
  .readonly();

// An error of the listening server, of which the Host keeps only its words.
const serverError = z
  .tuple([z.unknown()])
  .readonly()
  .transform(([cause]) => describe(cause));

const arrivalData = z.discriminatedUnion("kind", [
  z.object({ handed: accepted, kind: z.literal("connection") }).readonly(),
  z.object({ handed: upgradeRequest, kind: z.literal("upgrade") }).readonly(),
  z.object({ handed: plainRequest, kind: z.literal("request") }).readonly(),
  z.object({ handed: serverError, kind: z.literal("error") }).readonly(),
]);

// The stream carries each arrival as the data of an event (arrivals.ts).
const arrivalSchema = z.tuple([z.object({ data: arrivalData }).readonly()]).readonly();

type ServerArrival<Kind extends z.infer<typeof arrivalData>["kind"]> = Extract<
  z.infer<typeof arrivalData>,
  { readonly kind: Kind }
>;

// A socket the server accepted, which the Host keeps until it closes.
type AcceptedSocket = Socket;

const serverArrivals = (server: Readonly<Server>): AsyncIterable<unknown> =>
  arrivalsUntilClose(server, ["connection", "upgrade", "request", "error"]);

export { arrivalSchema, serverArrivals };

export type { AcceptedSocket, ServerArrival };
