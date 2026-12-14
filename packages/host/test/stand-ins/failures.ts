import type { Done } from "@dm-bench/host";
import type { Failure } from "@dm-bench/contract";
import { smallestMessageLimit } from "@dm-bench/contract";

/* The failures the stand-in injects into the calls the Host makes to it: each is a throw of some
   kind, a failed result, or for an interrupt a rejection or a promise that does not settle. */

/* The calls the Host makes to the stand-in, and the two looks at a process's output: its
   `happenings` and the iterator they give ([Symbol.asyncIterator]()). */
type Call = "answer" | "close" | "happenings" | "interrupt" | "iterate" | "open" | "send";

/* How a call fails: by a throw of an Error, of a text, of an object with the failure's words, of
   a value that holds itself, of one with words far longer than a failure's, of a function, which
   has no JSON text, or of a value whose description itself throws (an Error whose message
   throws when it is read, a revoked Proxy); by a failed result; and for an interrupt also by a
   rejection, by a promise that never settles, or by one that rejects only when the test lets it
   (`rejectInterrupt`). */
type HowItFails =
  | "hang"
  | "later"
  | "reject"
  | "result"
  | "throw"
  | "throwCircular"
  | "throwLong"
  | "throwNothing"
  | "throwOther"
  | "throwRevoked"
  | "throwText"
  | "throwUndescribable";

// A failure the stand-in injects into one call.
interface Injected {
  readonly how: HowItFails;
  readonly message: string;
}

interface Unavailable {
  readonly failure: Failure<"harnessUnavailable">;
  readonly ok: false;
}

// Far longer than the words of a failure may be.
const longWords = "x".repeat(smallestMessageLimit);

// A value that holds itself, which has no JSON text.
interface Circular {
  readonly message: string;
  self?: Circular;
}

// A Harness may throw what is not an Error; the types of the stand-in cannot say so.
const throwValue = (cause: unknown): never => {
  throw cause;
};

const circular = (message: string): Circular => {
  const thrown: Circular = { message };

  thrown.self = thrown;

  return thrown;
};

// An Error whose message throws when it is read.
const undescribable = (message: string): Error => {
  const thrown = new Error(message);

  Object.defineProperty(thrown, "message", {
    get: (): never => throwValue(new Error(`the message of ${message} cannot be read`)),
  });

  return thrown;
};

// A Proxy that was revoked: every look at it throws, also whether it is an Error.
const revoked = (message: string): Error => {
  const { proxy, revoke } = Proxy.revocable(new Error(message), {});

  revoke();

  return proxy;
};

const failedResult = (message: string): Unavailable => ({
  failure: { code: "harnessUnavailable", message },
  ok: false,
});

// What a call does that fails in each way: it throws, or gives the failed result.
const failing = {
  hang: failedResult,
  later: failedResult,
  reject: failedResult,
  result: failedResult,
  throw: (message): never => throwValue(new Error(message)),
  throwCircular: (message): never => throwValue(circular(message)),
  throwLong: (message): never => throwValue({ message: `${message}${longWords}` }),
  throwNothing: (message): never => throwValue((): string => message),
  throwOther: (message): never => throwValue({ message }),
  throwRevoked: (message): never => throwValue(revoked(message)),
  throwText: (message): never => throwValue(message),
  throwUndescribable: (message): never => throwValue(undescribable(message)),
} satisfies Record<HowItFails, (message: string) => Unavailable>;

// A call that fails by a throw throws; any other way gives the failed result.
const failedWith = ({ how, message }: Injected): Unavailable => failing[how](message);

/* A look at the output that fails as planned: a throw, for a getter and an iterator have no
   result to fail with; a way that is no throw throws an Error with the failure's words. */
const thrownFor = (injected: Injected): never => {
  failedWith(injected);

  return throwValue(new Error(injected.message));
};

// An interrupt that fails as planned: it never settles, rejects, throws, or gives a failed result.
const interruptFailing = async (injected: Injected): Promise<Done> => {
  if (injected.how === "hang") {
    const never = await Promise.withResolvers<Done>().promise;

    return never;
  }

  if (injected.how === "reject") {
    throw new Error(injected.message);
  }

  return failedWith(injected);
};

export { failedWith, interruptFailing, thrownFor };

export type { Call, HowItFails, Injected };
