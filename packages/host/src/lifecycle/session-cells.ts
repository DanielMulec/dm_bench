import type { SessionEvent, SessionPhase } from "./session-phases.ts";
import type { Catalogue } from "./cell.ts";

/* Every cell of a Session's table, by name. `says` is what happens, in plain words; `next` is
   where it may lead. A failure item is an item of the conversation that says in plain words what
   failed; when no Client can be shown it any more (the Host is closing its connections), the Host
   also passes it to its failure report. */

const sessionCells = {
  alreadyEnded: {
    events: ["hostStops"],
    next: ["stays"],
    says: "The Session has no process, so it is already settled for the Host's stop.",
  },
  appendText: {
    events: ["textPiece"],
    next: ["stays"],
    says: "Appends the piece to the text of the turn, which the turn's first piece opens as a new item, and sends it at once, cut into parts within the message limit if it is long.",
  },
  appendTextIfTurnRuns: {
    events: ["textPiece"],
    next: ["stays"],
    says: "If the turn that ran when the stop began has not ended, appends the piece to its text and sends it at once, cut into parts within the message limit if it is long. Otherwise there is no text to append to: the piece is dropped and goes to the Host's failure report.",
  },
  closeLimitPassed: {
    events: ["limitPassed"],
    next: ["closeNotConfirmed", "stays"],
    says: "The process was not confirmed ended within the process limit. A failure item says that the Harness's process may still be running; waiting stopTurns get stopNotConfirmed. The Host does not kill it. For the Host's stop, this Session counts as not confirmed, and the stop's report names it; when it was the last Session the Host waited for, it tells the Host so (sessionsSettled). A late end of the process frees the Session. The limit of an earlier stop is ignored.",
  },
  closeTheProcess: {
    events: ["stopTurn", "hostStops"],
    next: ["closing", "closeNotConfirmed"],
    says: "Withdraws every open request, if any: its item shows withdrawn and the Harness gets a deny; a deny the Harness does not take is a failure item. Asks the Harness to close the process and starts the process limit; answers to stopTurn wait for the outcome. If the close fails at once: a failure item, waiting stopTurns get stopNotConfirmed, and the Session is closeNotConfirmed.",
  },
  confirmClose: {
    events: ["processEnded"],
    next: ["noProcess"],
    says: "The process is confirmed ended. Completes the turn's text item, puts a failure item only if the process ended with an error, and answers waiting stopTurns with ok. For the Host's stop, this Session counts as ended; when it was the last Session the Host waited for, it tells the Host so (sessionsSettled). After a close that was not confirmed, this late end frees the Session.",
  },
  confirmInterrupt: {
    events: ["turnEnded"],
    next: ["ready"],
    says: "The stop is confirmed: completes the turn's text item, puts a failure item if the Harness reports a failure, and answers waiting stopTurns with ok. After a stop that was not confirmed, this late end frees the Session.",
  },
  dropPiece: {
    events: ["textPiece"],
    next: ["stays"],
    says: "No turn runs, so there is no text to append to: the piece is dropped. It can only come from a Harness that is out of order, so it also goes to the Host's failure report.",
  },
  endTurn: {
    events: ["turnEnded"],
    next: ["ready"],
    says: "The turn is over. Withdraws every open request, completes the turn's text item, and puts a failure item if the Harness reports a failure.",
  },
  forgetConnection: {
    events: ["detach"],
    next: ["stays"],
    says: "Sends the Session's events to this connection no more. Open permission requests stay open: they belong to the Session, not to a connection.",
  },
  ignoreWithdrawal: {
    events: ["withdrawn"],
    next: ["stays"],
    says: "No request is open now, so there is nothing to withdraw: ignored.",
  },
  interruptLimitPassed: {
    events: ["limitPassed"],
    next: ["interruptNotConfirmed", "stays"],
    says: "The turn did not end within the turn-stop limit. A failure item says that the Harness did not confirm the stop and may still be working; waiting stopTurns get stopNotConfirmed. The Host does not close the process by itself: a late end of the turn frees the Session, and a second stopTurn closes the process. The limit of an earlier stop is ignored.",
  },
  interruptRefused: {
    events: ["interruptFailed"],
    next: ["interruptNotConfirmed", "stays"],
    says: "The stop failed. A failure item says that the Harness did not take the stop, and why; waiting stopTurns get stopNotConfirmed. The process stays open, and a second stopTurn closes it. If the interrupt belongs to an earlier stop, only the failure item is put.",
  },
  interruptTheTurn: {
    events: ["stopTurn"],
    next: ["stopping"],
    says: "Withdraws every open request: its item shows withdrawn and the Harness gets a deny; a deny the Harness does not take is a failure item. Asks the Harness to interrupt the turn and starts the turn-stop limit. The answer to stopTurn waits for the outcome.",
  },
  joinTheStop: {
    events: ["stopTurn"],
    next: ["stays"],
    says: "A stop is under way. This stopTurn gets the same answer as the first when it ends.",
  },
  keepClosing: {
    events: ["hostStops"],
    next: ["stays"],
    says: "The process is already closing. The Host's stop waits for the same outcome.",
  },
  lateInterruptFailure: {
    events: ["interruptFailed"],
    next: ["stays"],
    says: "An interrupt failed after its stop had ended in another way. A failure item with the reason; nothing else changes.",
  },
  nothingToStop: {
    events: ["stopTurn"],
    next: ["stays"],
    says: "No turn runs, so the stop succeeds at once.",
  },
  openProcessAndSend: {
    events: ["prompt"],
    next: ["running", "ready", "closeNotConfirmed", "stays"],
    says: "Opens a Harness process for the Session, inside the failure handling, and hands it the prompt. Both worked: puts the prompt into the conversation and answers ok. Opening failed (by a failed result, a throw, or something given back that is no result): a failure item with the reason, the answer harnessUnavailable, and the phase stays. The process opened but did not take the prompt: a failure item, harnessUnavailable, and the Session is ready. The process opened but its output cannot be read (looking at it throws, or gives no iterator with a `next` to call), so the Host can never learn that it ended: a failure item with the reason and harnessUnavailable; the Host asks the Harness to close the process, and a second failure item says that the process may still be running (or that the Harness did not take the close) and that this Session cannot go on, so that a new Session must be started. The Session is closeNotConfirmed and holds the process: a stopTurn and the Host's stop ask for the close again, and the stop's report names the Session.",
  },
  openRequest: {
    events: ["asked"],
    next: ["waitingForAnswer", "stays"],
    says: "Opens a permission request of this turn and puts its item with the status open. An ask under an id that the Host denied in this turn because the Harness asked twice with it opens no request: the Harness gets a deny at once and a failure item says so; if the deny fails, a second failure item. The phase stays.",
  },
  openRequestUnlessAsked: {
    events: ["asked"],
    next: ["running", "stays"],
    says: "Opens a permission request of this turn and puts its item with the status open. An ask with the id of a request that is still open is not opened: the Harness asked twice with one id, and the Host fails closed. The Harness gets one deny for that id; the open request ends as denied, which the Clients see; a failure item says that the Harness asked twice with one id; if the deny fails, a second failure item. An answer that comes later for that request gets requestNotOpen. The Harness cannot tell which of its asks that one deny answered, so the id stays denied until the turn ends: every later ask under it in this turn opens no request, gets a deny at once, and a failure item says so. So no allow follows, in this turn, the deny the Host gave for that id. The Session is running again when no request is left open.",
  },
  outputAfterEnd: {
    events: ["textPiece", "asked", "withdrawn", "turnEnded", "unreadable", "processEnded"],
    next: ["stays"],
    says: "Cannot happen: the Session has no process, and the Host reads nothing more from a process whose output ended. If it comes anyway, it changes nothing and goes to the Host's failure report.",
  },
  passAnswer: {
    events: ["answer"],
    next: ["running", "stays"],
    says: "If the request is open in this turn, hands the decision to the Harness and puts the request with its new status, allowed or denied; the Session is running again when no other request is open. If the Harness did not take the decision: a failure item, the answer harnessUnavailable, and the request stays open. If the request is not open: requestNotOpen, and nothing changes.",
  },
  processEndedUnasked: {
    events: ["processEnded"],
    next: ["noProcess"],
    says: "The process ended although the Host did not close it. Withdraws every open request, completes the turn's text item, and puts a failure item that the Harness's process ended, with the error if it reported one. Waiting stopTurns answer ok: nothing runs any more. The next prompt opens a new process.",
  },
  refuseAnswer: {
    events: ["answer"],
    next: ["stays"],
    says: "Refused with requestNotOpen: no request of this Session is open now. Nothing changes: an answer never sets the Session running.",
  },
  refuseBusy: {
    events: ["prompt"],
    next: ["stays"],
    says: "Refused with sessionBusy: a turn runs, or a stop has not ended. Nothing changes.",
  },
  refuseLateAsk: {
    events: ["asked"],
    next: ["stays"],
    says: "Refused at once, because no turn runs or a stop has begun: the Harness gets a deny and nothing is shown. If the deny fails: a failure item.",
  },
  refuseUnreadable: {
    events: ["unreadable"],
    next: ["stays"],
    says: "The report is not taken. A failure item says what the Harness reported and why the Host could not read it, and the Host's failure report gets the same words. A permission request whose id the Host can read gets a deny, so that the Harness does not wait for an answer; if the deny fails: a second failure item. A report of the end of a turn is followed by the end of the turn without a failure, which the Session takes next.",
  },
  refuseUnreadableWhileWaiting: {
    events: ["unreadable"],
    next: ["running", "stays"],
    says: "The report is not taken. A failure item says what the Harness reported and why the Host could not read it, and the Host's failure report gets the same words. A permission request whose id the Host can read gets a deny, so that the Harness does not wait for an answer; if the deny fails: a second failure item. When a request that is still open holds that id, the Harness asked twice with one id, and that request ends as denied too: the Clients see it denied, a failure item says that the Harness asked twice with one id, an answer that comes later for it gets requestNotOpen, the id stays denied until the turn ends, as for an ask that is read, and the Session is running again when no request is left open. A report of the end of a turn is followed by the end of the turn without a failure, which the Session takes next.",
  },
  sendIntoProcess: {
    events: ["prompt"],
    next: ["running", "stays"],
    says: "Hands the prompt to the open process. It took it: puts the prompt into the conversation and answers ok. It did not: a failure item with the reason, the answer harnessUnavailable, and the phase stays.",
  },
  serveSnapshot: {
    events: ["attach"],
    next: ["stays"],
    says: "Sends the Session as it is now, in parts within the message limit, and from then on each of its events to this connection.",
  },
  staleLimit: {
    events: ["limitPassed"],
    next: ["stays"],
    says: "The limit of a stop that has already ended: ignored.",
  },
  turnEndOutsideTurn: {
    events: ["turnEnded"],
    next: ["stays"],
    says: "No turn runs. A failure it reports becomes a failure item, so that no failure goes unreported; otherwise it is ignored.",
  },
  turnEndWhileClosing: {
    events: ["turnEnded"],
    next: ["stays"],
    says: "The turn is over, but the process is not yet confirmed ended. Completes the turn's text item and puts a failure item if the Harness reports a failure.",
  },
  withdrawRequest: {
    events: ["withdrawn"],
    next: ["running", "stays"],
    says: "If the request is open, its item shows withdrawn, and the Session is running again when no other request is open. A request that is not open (refused, answered or unknown) is ignored.",
  },
} as const satisfies Catalogue<SessionEvent, SessionPhase>;

type SessionCells = typeof sessionCells;

export { sessionCells };

export type { SessionCells };
