import type { Failure, JsonValue, Params, Result } from "@dm-bench/contract";

/* The seam between the Host and a Harness: what the Host asks of a Harness, and what a Harness
   reports. Claude Code comes in here in ticket 4; the tests put a stand-in here. The Host trusts
   no Harness to keep these types: it makes every call inside its failure handling (guard.ts). */

type Prompt = Params<"sendPrompt">["prompt"];

type Decision = Params<"answerPermission">["answer"]["decision"];

// What a Harness reports while its process runs, in the order it happens.
type Happening =
  | { readonly type: "textPiece"; readonly text: string }
  | {
      readonly askId: string;
      readonly input: JsonValue;
      readonly toolName: string;
      readonly type: "asked";
    }
  | { readonly askId: string; readonly type: "withdrawn" }
  | { readonly failure?: string; readonly type: "turnEnded" };

// The outcome of a call that gives nothing back when it works.
type Done =
  | { readonly ok: true }
  | { readonly failure: Failure<"harnessUnavailable">; readonly ok: false };

/* One process of a Harness, for one Session. Its happenings end, or fail, only when the process
   has ended: that is the one way the Host learns that a process is gone. */
interface HarnessProcess {
  readonly answer: (askId: string, decision: Decision) => Done;
  readonly close: () => Done;
  readonly happenings: Readonly<AsyncIterable<Happening>>;
  readonly interrupt: () => Readonly<Promise<Done>>;
  readonly send: (prompt: Prompt) => Done;
}

// What the Host tells a Harness about the Session it opens a process for.
interface SessionPlace {
  readonly projectPath: string;
  readonly sessionId: string;
}

interface Harness {
  readonly open: (place: SessionPlace) => Result<HarnessProcess, "harnessUnavailable">;
}

export type { Decision, Done, Happening, Harness, HarnessProcess, Prompt, SessionPlace };
