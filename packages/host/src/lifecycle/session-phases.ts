import type { EventEntry, PhaseEntry } from "./cell.ts";
import type { SessionState } from "@dm-bench/contract";

/* The phases of one Session as the Host holds it, and the events that can reach a Session. A
   phase is finer than the state a Client is shown: two phases can show the same state when the
   Host waits for different things in them. */

const sessionPhases = [
  {
    means:
      "The Session has no Harness process: it is new, or its process ended. A prompt opens one.",
    phase: "noProcess",
  },
  {
    means: "The process is open and no turn runs.",
    phase: "ready",
  },
  {
    means: "A turn runs, and no permission request of it is open.",
    phase: "running",
  },
  {
    means: "A turn runs, and at least one of its permission requests is open.",
    phase: "waitingForAnswer",
  },
  {
    means:
      "The Host asked the Harness to interrupt the turn and waits for the turn's end, at most for the turn-stop limit (10 s by default).",
    phase: "stopping",
  },
  {
    means:
      "The Host asked the Harness to close the process and waits until its end is confirmed, at most for the process limit (8 s by default).",
    phase: "closing",
  },
  {
    means:
      "An interrupt failed or its limit passed. The process is open and may still run the turn. The Host keeps reading what it reports.",
    phase: "interruptNotConfirmed",
  },
  {
    means:
      "A close failed or its limit passed. The process may still run. The Host keeps reading what it reports.",
    phase: "closeNotConfirmed",
  },
] as const satisfies readonly PhaseEntry<string>[];

const sessionEvents = [
  { event: "attach", label: "A Client attaches" },
  { event: "detach", label: "A connection that was attached goes" },
  { event: "prompt", label: "A prompt arrives (sendPrompt)" },
  { event: "answer", label: "An answer to a permission request arrives (answerPermission)" },
  { event: "stopTurn", label: "A Client stops the turn (stopTurn)" },
  { event: "textPiece", label: "The Harness sends a piece of the answer's text" },
  { event: "asked", label: "The Harness asks for a permission" },
  { event: "withdrawn", label: "The Harness withdraws a permission request" },
  { event: "turnEnded", label: "The Harness says the turn ended" },
  {
    event: "unreadable",
    label: "The Harness reports something that is not what the seam promises",
  },
  { event: "processEnded", label: "The process's output ends: the process has ended" },
  {
    event: "interruptFailed",
    label: "The Harness's interrupt fails: a failed result or a rejection, with or without words",
  },
  { event: "limitPassed", label: "The limit of the stop under way passes" },
  { event: "hostStops", label: "The Host begins to stop" },
] as const satisfies readonly EventEntry<string>[];

type SessionPhase = (typeof sessionPhases)[number]["phase"];

type SessionEvent = (typeof sessionEvents)[number]["event"];

// The state a Client is shown in each phase.
const clientStates = {
  closeNotConfirmed: "stopNotConfirmed",
  closing: "closing",
  interruptNotConfirmed: "stopNotConfirmed",
  noProcess: "ready",
  ready: "ready",
  running: "running",
  stopping: "stopping",
  waitingForAnswer: "waitingForAnswer",
} as const satisfies Readonly<Record<SessionPhase, SessionState>>;

export { clientStates, sessionEvents, sessionPhases };

export type { SessionEvent, SessionPhase };
