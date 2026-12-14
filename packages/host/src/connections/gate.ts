import { createHash, timingSafeEqual } from "node:crypto";

/* Who may open a WebSocket to the Host, decided at the HTTP upgrade before the WebSocket library
   sees the request, so that a refused connection never becomes a WebSocket and changes nothing
   in the Host. The Origin is checked first: a web page of another origin is refused the same
   way whether it holds a token or not. A missing Origin is allowed, because a browser always
   sends one and only a program outside a browser can leave it out; such a program still needs
   the launch's token. */

interface Door {
  readonly allowedOrigins: readonly string[];
  readonly token: string;
}

// What the upgrade request brings that the gate reads.
interface Knock {
  readonly origin: string | undefined;
  readonly url: string | undefined;
}

// An HTTP refusal: its status and status line words, and the code and words of its JSON body.
interface HttpRefusal {
  readonly code: string;
  readonly message: string;
  readonly status: number;
  readonly statusText: string;
}

type Verdict = { readonly let: true } | { readonly let: false; readonly refusal: HttpRefusal };

const forbidden = 403;

const unauthorized = 401;

const tokenParameter = "token";

const digest = (text: string): Buffer => createHash("sha256").update(text).digest();

// The digests have the same length, which a comparison in constant time needs.
const sameToken = (given: string, token: string): boolean =>
  timingSafeEqual(digest(given), digest(token));

// Node types a request's url as optional, because a client's response has none; a server's has one.
const tokenIn = (url: string | undefined): string =>
  URL.parse(url ?? "/", "http://127.0.0.1")?.searchParams.get(tokenParameter) ?? "";

const judgeUpgrade = (door: Door, { origin = "", url }: Knock): Verdict => {
  if (origin !== "" && !door.allowedOrigins.includes(origin)) {
    return {
      let: false,
      refusal: {
        code: "originNotAllowed",
        message: `A connection from ${origin} is not allowed.`,
        status: forbidden,
        statusText: "Forbidden",
      },
    };
  }

  if (!sameToken(tokenIn(url), door.token)) {
    return {
      let: false,
      refusal: {
        code: "tokenNotValid",
        message: "The connection needs the token of this launch of the Host.",
        status: unauthorized,
        statusText: "Unauthorized",
      },
    };
  }

  return { let: true };
};

// The gate's judgement as the Host's table uses it: a refusal, or "let in".
const judgeRequest = (door: Door, knock: Knock): HttpRefusal | "let in" => {
  const verdict = judgeUpgrade(door, knock);

  return verdict.let ? "let in" : verdict.refusal;
};

export { judgeRequest, tokenParameter };

export type { Door, HttpRefusal, Knock };
