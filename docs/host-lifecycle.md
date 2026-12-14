# The Host's lifecycle

Written by `pnpm lifecycle` from `packages/host/src/lifecycle/`. A test fails when this file differs from what that command writes, so do not edit it by hand: change the tables and run the command.

The Host handles one event at a time, and handling an event never waits. For every phase of the Host and of a Session, and for every event that can reach it, from a Client, from the Harness or from the Host itself, the tables below say what happens. A phase is a state as the Host holds it; what a Client is shown of a Session is the state named beside each phase. The name in parentheses at the end of a line is the cell's name in the code.

## The four outcomes of a stop

- **A turn is interrupted, and the Session is ready for a prompt:** stopping, then ready.
- **A process is closing:** closing.
- **A process is confirmed ended:** closing, then noProcess.
- **A stop failed, or its limit passed:** interruptNotConfirmed or closeNotConfirmed; a Client sees stopNotConfirmed. The Host never reports an end that is not confirmed as a stop that worked, and the Host's own code never kills the process.

## What no cell covers

- **A Host that dies** (a crash, or SIGKILL) runs no cell. What then happens to the Harness's processes is for the process model of the Harness module (ticket 4 or later).

# A Session

## The phases of a Session

- **noProcess** (a Client sees ready): The Session has no Harness process: it is new, or its process ended. A prompt opens one.
- **ready** (a Client sees ready): The process is open and no turn runs.
- **running** (a Client sees running): A turn runs, and no permission request of it is open.
- **waitingForAnswer** (a Client sees waitingForAnswer): A turn runs, and at least one of its permission requests is open.
- **stopping** (a Client sees stopping): The Host asked the Harness to interrupt the turn and waits for the turn's end, at most for the turn-stop limit (10 s by default).
- **closing** (a Client sees closing): The Host asked the Harness to close the process and waits until its end is confirmed, at most for the process limit (8 s by default).
- **interruptNotConfirmed** (a Client sees stopNotConfirmed): An interrupt failed or its limit passed. The process is open and may still run the turn. The Host keeps reading what it reports.
- **closeNotConfirmed** (a Client sees stopNotConfirmed): A close failed or its limit passed. The process may still run. The Host keeps reading what it reports.

## A Session, in every phase

- **A Client attaches.** Sends the Session as it is now, in parts within the message limit, and from then on each of its events to this connection. The phase stays. (`serveSnapshot`)
- **A connection that was attached goes.** Sends the Session's events to this connection no more. Open permission requests stay open: they belong to the Session, not to a connection. The phase stays. (`forgetConnection`)

## A Session, in the phase noProcess

- **A prompt arrives (sendPrompt).** Opens a Harness process for the Session, inside the failure handling, and hands it the prompt. Both worked: puts the prompt into the conversation and answers ok. Opening failed: a failure item with the reason, the answer harnessUnavailable, and the phase stays. The process opened but did not take the prompt: a failure item, harnessUnavailable, and the Session is ready. Leads to **running**, **ready** or the same phase. (`openProcessAndSend`)
- **An answer to a permission request arrives (answerPermission).** Refused with requestNotOpen: no request of this Session is open now. Nothing changes: an answer never sets the Session running. The phase stays. (`refuseAnswer`)
- **A Client stops the turn (stopTurn).** No turn runs, so the stop succeeds at once. The phase stays. (`nothingToStop`)
- **The Harness sends a piece of the answer's text; The Harness asks for a permission; The Harness withdraws a permission request; The Harness says the turn ended; The process's output ends: the process has ended.** Cannot happen: the Session has no process, and the Host reads nothing more from a process whose output ended. If it comes anyway, it changes nothing and goes to the Host's failure report. The phase stays. (`outputAfterEnd`)
- **The Harness's interrupt fails: a failed result or a rejection, with or without words.** An interrupt failed after its stop had ended in another way. A failure item with the reason; nothing else changes. The phase stays. (`lateInterruptFailure`)
- **The limit of the stop under way passes.** The limit of a stop that has already ended: ignored. The phase stays. (`staleLimit`)
- **The Host begins to stop.** The Session has no process, so it is already settled for the Host's stop. The phase stays. (`alreadyEnded`)

## A Session, in the phase ready

- **A prompt arrives (sendPrompt).** Hands the prompt to the open process. It took it: puts the prompt into the conversation and answers ok. It did not: a failure item with the reason, the answer harnessUnavailable, and the phase stays. Leads to **running** or the same phase. (`sendIntoProcess`)
- **An answer to a permission request arrives (answerPermission).** Refused with requestNotOpen: no request of this Session is open now. Nothing changes: an answer never sets the Session running. The phase stays. (`refuseAnswer`)
- **A Client stops the turn (stopTurn).** No turn runs, so the stop succeeds at once. The phase stays. (`nothingToStop`)
- **The Harness sends a piece of the answer's text.** No turn runs, so there is no text to append to: the piece is dropped. It can only come from a Harness that is out of order, so it also goes to the Host's failure report. The phase stays. (`dropPiece`)
- **The Harness asks for a permission.** Refused at once, because no turn runs or a stop has begun: the Harness gets a deny and nothing is shown. If the deny fails: a failure item. The phase stays. (`refuseLateAsk`)
- **The Harness withdraws a permission request.** No request is open now, so there is nothing to withdraw: ignored. The phase stays. (`ignoreWithdrawal`)
- **The Harness says the turn ended.** No turn runs. A failure it reports becomes a failure item, so that no failure goes unreported; otherwise it is ignored. The phase stays. (`turnEndOutsideTurn`)
- **The process's output ends: the process has ended.** The process ended although the Host did not close it. Withdraws every open request, completes the turn's text item, and puts a failure item that the Harness's process ended, with the error if it reported one. Waiting stopTurns answer ok: nothing runs any more. The next prompt opens a new process. Leads to **noProcess**. (`processEndedUnasked`)
- **The Harness's interrupt fails: a failed result or a rejection, with or without words.** An interrupt failed after its stop had ended in another way. A failure item with the reason; nothing else changes. The phase stays. (`lateInterruptFailure`)
- **The limit of the stop under way passes.** The limit of a stop that has already ended: ignored. The phase stays. (`staleLimit`)
- **The Host begins to stop.** Withdraws every open request, if any: its item shows withdrawn and the Harness gets a deny; a deny the Harness does not take is a failure item. Asks the Harness to close the process and starts the process limit; answers to stopTurn wait for the outcome. If the close fails at once: a failure item, waiting stopTurns get stopNotConfirmed, and the Session is closeNotConfirmed. Leads to **closing** or **closeNotConfirmed**. (`closeTheProcess`)

## A Session, in the phase running

- **A prompt arrives (sendPrompt).** Refused with sessionBusy: a turn runs, or a stop has not ended. Nothing changes. The phase stays. (`refuseBusy`)
- **An answer to a permission request arrives (answerPermission).** Refused with requestNotOpen: no request of this Session is open now. Nothing changes: an answer never sets the Session running. The phase stays. (`refuseAnswer`)
- **A Client stops the turn (stopTurn).** Withdraws every open request: its item shows withdrawn and the Harness gets a deny; a deny the Harness does not take is a failure item. Asks the Harness to interrupt the turn and starts the turn-stop limit. The answer to stopTurn waits for the outcome. Leads to **stopping**. (`interruptTheTurn`)
- **The Harness sends a piece of the answer's text.** Appends the piece to the text of the turn, which the turn's first piece opens as a new item, and sends it at once, cut into parts within the message limit if it is long. The phase stays. (`appendText`)
- **The Harness asks for a permission.** Opens a permission request of this turn and puts its item with the status open. Leads to **waitingForAnswer**. (`openRequest`)
- **The Harness withdraws a permission request.** No request is open now, so there is nothing to withdraw: ignored. The phase stays. (`ignoreWithdrawal`)
- **The Harness says the turn ended.** The turn is over. Withdraws every open request, completes the turn's text item, and puts a failure item if the Harness reports a failure. Leads to **ready**. (`endTurn`)
- **The process's output ends: the process has ended.** The process ended although the Host did not close it. Withdraws every open request, completes the turn's text item, and puts a failure item that the Harness's process ended, with the error if it reported one. Waiting stopTurns answer ok: nothing runs any more. The next prompt opens a new process. Leads to **noProcess**. (`processEndedUnasked`)
- **The Harness's interrupt fails: a failed result or a rejection, with or without words.** An interrupt failed after its stop had ended in another way. A failure item with the reason; nothing else changes. The phase stays. (`lateInterruptFailure`)
- **The limit of the stop under way passes.** The limit of a stop that has already ended: ignored. The phase stays. (`staleLimit`)
- **The Host begins to stop.** Withdraws every open request, if any: its item shows withdrawn and the Harness gets a deny; a deny the Harness does not take is a failure item. Asks the Harness to close the process and starts the process limit; answers to stopTurn wait for the outcome. If the close fails at once: a failure item, waiting stopTurns get stopNotConfirmed, and the Session is closeNotConfirmed. Leads to **closing** or **closeNotConfirmed**. (`closeTheProcess`)

## A Session, in the phase waitingForAnswer

- **A prompt arrives (sendPrompt).** Refused with sessionBusy: a turn runs, or a stop has not ended. Nothing changes. The phase stays. (`refuseBusy`)
- **An answer to a permission request arrives (answerPermission).** If the request is open in this turn, hands the decision to the Harness and puts the request with its new status, allowed or denied; the Session is running again when no other request is open. If the Harness did not take the decision: a failure item, the answer harnessUnavailable, and the request stays open. If the request is not open: requestNotOpen, and nothing changes. Leads to **running** or the same phase. (`passAnswer`)
- **A Client stops the turn (stopTurn).** Withdraws every open request: its item shows withdrawn and the Harness gets a deny; a deny the Harness does not take is a failure item. Asks the Harness to interrupt the turn and starts the turn-stop limit. The answer to stopTurn waits for the outcome. Leads to **stopping**. (`interruptTheTurn`)
- **The Harness sends a piece of the answer's text.** Appends the piece to the text of the turn, which the turn's first piece opens as a new item, and sends it at once, cut into parts within the message limit if it is long. The phase stays. (`appendText`)
- **The Harness asks for a permission.** Opens a permission request of this turn and puts its item with the status open. Leads to **waitingForAnswer**. (`openRequest`)
- **The Harness withdraws a permission request.** If the request is open, its item shows withdrawn, and the Session is running again when no other request is open. A request that is not open (refused, answered or unknown) is ignored. Leads to **running** or the same phase. (`withdrawRequest`)
- **The Harness says the turn ended.** The turn is over. Withdraws every open request, completes the turn's text item, and puts a failure item if the Harness reports a failure. Leads to **ready**. (`endTurn`)
- **The process's output ends: the process has ended.** The process ended although the Host did not close it. Withdraws every open request, completes the turn's text item, and puts a failure item that the Harness's process ended, with the error if it reported one. Waiting stopTurns answer ok: nothing runs any more. The next prompt opens a new process. Leads to **noProcess**. (`processEndedUnasked`)
- **The Harness's interrupt fails: a failed result or a rejection, with or without words.** An interrupt failed after its stop had ended in another way. A failure item with the reason; nothing else changes. The phase stays. (`lateInterruptFailure`)
- **The limit of the stop under way passes.** The limit of a stop that has already ended: ignored. The phase stays. (`staleLimit`)
- **The Host begins to stop.** Withdraws every open request, if any: its item shows withdrawn and the Harness gets a deny; a deny the Harness does not take is a failure item. Asks the Harness to close the process and starts the process limit; answers to stopTurn wait for the outcome. If the close fails at once: a failure item, waiting stopTurns get stopNotConfirmed, and the Session is closeNotConfirmed. Leads to **closing** or **closeNotConfirmed**. (`closeTheProcess`)

## A Session, in the phase stopping

- **A prompt arrives (sendPrompt).** Refused with sessionBusy: a turn runs, or a stop has not ended. Nothing changes. The phase stays. (`refuseBusy`)
- **An answer to a permission request arrives (answerPermission).** Refused with requestNotOpen: no request of this Session is open now. Nothing changes: an answer never sets the Session running. The phase stays. (`refuseAnswer`)
- **A Client stops the turn (stopTurn).** A stop is under way. This stopTurn gets the same answer as the first when it ends. The phase stays. (`joinTheStop`)
- **The Harness sends a piece of the answer's text.** Appends the piece to the text of the turn, which the turn's first piece opens as a new item, and sends it at once, cut into parts within the message limit if it is long. The phase stays. (`appendText`)
- **The Harness asks for a permission.** Refused at once, because no turn runs or a stop has begun: the Harness gets a deny and nothing is shown. If the deny fails: a failure item. The phase stays. (`refuseLateAsk`)
- **The Harness withdraws a permission request.** No request is open now, so there is nothing to withdraw: ignored. The phase stays. (`ignoreWithdrawal`)
- **The Harness says the turn ended.** The stop is confirmed: completes the turn's text item, puts a failure item if the Harness reports a failure, and answers waiting stopTurns with ok. After a stop that was not confirmed, this late end frees the Session. Leads to **ready**. (`confirmInterrupt`)
- **The process's output ends: the process has ended.** The process ended although the Host did not close it. Withdraws every open request, completes the turn's text item, and puts a failure item that the Harness's process ended, with the error if it reported one. Waiting stopTurns answer ok: nothing runs any more. The next prompt opens a new process. Leads to **noProcess**. (`processEndedUnasked`)
- **The Harness's interrupt fails: a failed result or a rejection, with or without words.** The stop failed. A failure item says that the Harness did not take the stop, and why; waiting stopTurns get stopNotConfirmed. The process stays open, and a second stopTurn closes it. If the interrupt belongs to an earlier stop, only the failure item is put. Leads to **interruptNotConfirmed** or the same phase. (`interruptRefused`)
- **The limit of the stop under way passes.** The turn did not end within the turn-stop limit. A failure item says that the Harness did not confirm the stop and may still be working; waiting stopTurns get stopNotConfirmed. The Host does not close the process by itself: a late end of the turn frees the Session, and a second stopTurn closes the process. The limit of an earlier stop is ignored. Leads to **interruptNotConfirmed** or the same phase. (`interruptLimitPassed`)
- **The Host begins to stop.** Withdraws every open request, if any: its item shows withdrawn and the Harness gets a deny; a deny the Harness does not take is a failure item. Asks the Harness to close the process and starts the process limit; answers to stopTurn wait for the outcome. If the close fails at once: a failure item, waiting stopTurns get stopNotConfirmed, and the Session is closeNotConfirmed. Leads to **closing** or **closeNotConfirmed**. (`closeTheProcess`)

## A Session, in the phase closing

- **A prompt arrives (sendPrompt).** Refused with sessionBusy: a turn runs, or a stop has not ended. Nothing changes. The phase stays. (`refuseBusy`)
- **An answer to a permission request arrives (answerPermission).** Refused with requestNotOpen: no request of this Session is open now. Nothing changes: an answer never sets the Session running. The phase stays. (`refuseAnswer`)
- **A Client stops the turn (stopTurn).** A stop is under way. This stopTurn gets the same answer as the first when it ends. The phase stays. (`joinTheStop`)
- **The Harness sends a piece of the answer's text.** If the turn that ran when the stop began has not ended, appends the piece to its text and sends it at once, cut into parts within the message limit if it is long. Otherwise there is no text to append to: the piece is dropped and goes to the Host's failure report. The phase stays. (`appendTextIfTurnRuns`)
- **The Harness asks for a permission.** Refused at once, because no turn runs or a stop has begun: the Harness gets a deny and nothing is shown. If the deny fails: a failure item. The phase stays. (`refuseLateAsk`)
- **The Harness withdraws a permission request.** No request is open now, so there is nothing to withdraw: ignored. The phase stays. (`ignoreWithdrawal`)
- **The Harness says the turn ended.** The turn is over, but the process is not yet confirmed ended. Completes the turn's text item and puts a failure item if the Harness reports a failure. The phase stays. (`turnEndWhileClosing`)
- **The process's output ends: the process has ended.** The process is confirmed ended. Completes the turn's text item, puts a failure item only if the process ended with an error, and answers waiting stopTurns with ok. For the Host's stop, this Session counts as ended; when it was the last Session the Host waited for, it tells the Host so (sessionsSettled). After a close that was not confirmed, this late end frees the Session. Leads to **noProcess**. (`confirmClose`)
- **The Harness's interrupt fails: a failed result or a rejection, with or without words.** An interrupt failed after its stop had ended in another way. A failure item with the reason; nothing else changes. The phase stays. (`lateInterruptFailure`)
- **The limit of the stop under way passes.** The process was not confirmed ended within the process limit. A failure item says that the Harness's process may still be running; waiting stopTurns get stopNotConfirmed. The Host does not kill it. For the Host's stop, this Session counts as not confirmed, and the stop's report names it; when it was the last Session the Host waited for, it tells the Host so (sessionsSettled). A late end of the process frees the Session. The limit of an earlier stop is ignored. Leads to **closeNotConfirmed** or the same phase. (`closeLimitPassed`)
- **The Host begins to stop.** The process is already closing. The Host's stop waits for the same outcome. The phase stays. (`keepClosing`)

## A Session, in the phase interruptNotConfirmed

- **A prompt arrives (sendPrompt).** Refused with sessionBusy: a turn runs, or a stop has not ended. Nothing changes. The phase stays. (`refuseBusy`)
- **An answer to a permission request arrives (answerPermission).** Refused with requestNotOpen: no request of this Session is open now. Nothing changes: an answer never sets the Session running. The phase stays. (`refuseAnswer`)
- **A Client stops the turn (stopTurn); The Host begins to stop.** Withdraws every open request, if any: its item shows withdrawn and the Harness gets a deny; a deny the Harness does not take is a failure item. Asks the Harness to close the process and starts the process limit; answers to stopTurn wait for the outcome. If the close fails at once: a failure item, waiting stopTurns get stopNotConfirmed, and the Session is closeNotConfirmed. Leads to **closing** or **closeNotConfirmed**. (`closeTheProcess`)
- **The Harness sends a piece of the answer's text.** Appends the piece to the text of the turn, which the turn's first piece opens as a new item, and sends it at once, cut into parts within the message limit if it is long. The phase stays. (`appendText`)
- **The Harness asks for a permission.** Refused at once, because no turn runs or a stop has begun: the Harness gets a deny and nothing is shown. If the deny fails: a failure item. The phase stays. (`refuseLateAsk`)
- **The Harness withdraws a permission request.** No request is open now, so there is nothing to withdraw: ignored. The phase stays. (`ignoreWithdrawal`)
- **The Harness says the turn ended.** The stop is confirmed: completes the turn's text item, puts a failure item if the Harness reports a failure, and answers waiting stopTurns with ok. After a stop that was not confirmed, this late end frees the Session. Leads to **ready**. (`confirmInterrupt`)
- **The process's output ends: the process has ended.** The process ended although the Host did not close it. Withdraws every open request, completes the turn's text item, and puts a failure item that the Harness's process ended, with the error if it reported one. Waiting stopTurns answer ok: nothing runs any more. The next prompt opens a new process. Leads to **noProcess**. (`processEndedUnasked`)
- **The Harness's interrupt fails: a failed result or a rejection, with or without words.** An interrupt failed after its stop had ended in another way. A failure item with the reason; nothing else changes. The phase stays. (`lateInterruptFailure`)
- **The limit of the stop under way passes.** The limit of a stop that has already ended: ignored. The phase stays. (`staleLimit`)

## A Session, in the phase closeNotConfirmed

- **A prompt arrives (sendPrompt).** Refused with sessionBusy: a turn runs, or a stop has not ended. Nothing changes. The phase stays. (`refuseBusy`)
- **An answer to a permission request arrives (answerPermission).** Refused with requestNotOpen: no request of this Session is open now. Nothing changes: an answer never sets the Session running. The phase stays. (`refuseAnswer`)
- **A Client stops the turn (stopTurn); The Host begins to stop.** Withdraws every open request, if any: its item shows withdrawn and the Harness gets a deny; a deny the Harness does not take is a failure item. Asks the Harness to close the process and starts the process limit; answers to stopTurn wait for the outcome. If the close fails at once: a failure item, waiting stopTurns get stopNotConfirmed, and the Session is closeNotConfirmed. Leads to **closing** or **closeNotConfirmed**. (`closeTheProcess`)
- **The Harness sends a piece of the answer's text.** If the turn that ran when the stop began has not ended, appends the piece to its text and sends it at once, cut into parts within the message limit if it is long. Otherwise there is no text to append to: the piece is dropped and goes to the Host's failure report. The phase stays. (`appendTextIfTurnRuns`)
- **The Harness asks for a permission.** Refused at once, because no turn runs or a stop has begun: the Harness gets a deny and nothing is shown. If the deny fails: a failure item. The phase stays. (`refuseLateAsk`)
- **The Harness withdraws a permission request.** No request is open now, so there is nothing to withdraw: ignored. The phase stays. (`ignoreWithdrawal`)
- **The Harness says the turn ended.** The turn is over, but the process is not yet confirmed ended. Completes the turn's text item and puts a failure item if the Harness reports a failure. The phase stays. (`turnEndWhileClosing`)
- **The process's output ends: the process has ended.** The process is confirmed ended. Completes the turn's text item, puts a failure item only if the process ended with an error, and answers waiting stopTurns with ok. For the Host's stop, this Session counts as ended; when it was the last Session the Host waited for, it tells the Host so (sessionsSettled). After a close that was not confirmed, this late end frees the Session. Leads to **noProcess**. (`confirmClose`)
- **The Harness's interrupt fails: a failed result or a rejection, with or without words.** An interrupt failed after its stop had ended in another way. A failure item with the reason; nothing else changes. The phase stays. (`lateInterruptFailure`)
- **The limit of the stop under way passes.** The limit of a stop that has already ended: ignored. The phase stays. (`staleLimit`)

# The Host

## The phases of the Host

- **serving**: The Host listens on 127.0.0.1 and serves its Clients. stop() has not been called.
- **closingSessions**: The stop has begun. The Host no longer listens; every upgrade is refused and every request and attach is answered with hostStopping. Each Session closes its process. The Host waits until every Session's process is confirmed ended, or its close failed at once or passed the process limit (8 s by default).
- **closingConnections**: Every Session is settled. The Host has sent close 1001 "The Host is stopping." to every connection and waits until each has closed, at most for the connection limit (1 s by default).
- **finishingWork**: Every connection has closed or has been cut off. The heartbeat has stopped. The Host waits until its server has closed, the close of every connection cut off has come, and its background work has settled, at most for the work limit (1 s by default).
- **stopped**: stop() has resolved with its report. The Host has no socket and no timer left, reads no output any more, and acts on nothing more.

## The Host, in the phase serving

- **A connection asks to become a WebSocket (the HTTP upgrade).** Checks the Origin, then the token, before the WebSocket library sees the request. An Origin that is present and not allowed: HTTP 403. A missing or wrong token: HTTP 401. Nothing in the Host changes. Otherwise the WebSocket opens with the message limit, joins the Host's connections, and the heartbeat watches it. The phase stays. (`gateUpgrade`)
- **A plain HTTP request arrives.** Answered with HTTP 426 and the header Upgrade: websocket: the Host speaks only WebSocket. The phase stays. (`answerUpgradeRequired`)
- **A valid request arrives on a connection.** addProject records the Project and answers its id. startSession answers unknownProject for an unknown Project, and otherwise starts a Session in the phase noProcess and answers its id. sendPrompt, answerPermission and stopTurn answer unknownSession for an unknown Session, and otherwise go to that Session's table. The phase stays. (`handleRequest`)
- **A valid attach arrives on a connection.** Answers unknownSession for an unknown Session. Otherwise the Session's table takes it, and it sends the snapshot. The phase stays. (`routeAttach`)
- **A frame arrives that is not a valid message.** Answered with invalidMessage, with the frame's id when one can be read (an id still open on the connection makes it a duplicateId), if the connection is still open. The connection stays open: one bad message ends only itself. The phase stays. (`refuseFrame`)
- **A frame, valid or not, carries an id still open on its connection.** Answered with invalidMessage in a response without an id, so that the open request still gets its one response with that id. The connection stays open. The phase stays. (`refuseDuplicateId`)
- **A connection breaks: a frame above the size limit, broken framing, or a reset.** The WebSocket library closes the connection itself (1009 for a frame above the size limit) before any of the frame reaches the Host, so nothing in the Host changes. The close follows as its own event. A Client that breaks its connection is no failure of the Host and is not reported. The phase stays. (`connectionBroke`)
- **A connection closes; it comes after every frame the connection sent before its close.** The connection leaves the Host's connections and is detached from every Session it was attached to. Answers it still waited for are dropped. Open permission requests stay. The phase stays. (`dropConnection`)
- **The heartbeat's interval passes.** A connection that has not answered the last two pings is cut off, and its close follows; its open permission requests stay. Every other connection gets a ping. A tick that comes more than one and a half intervals after the one before does nothing, neither ping nor cut, so that it counts no miss: the Mac slept, or the Host was busy. The phase stays. (`pingOrCut`)
- **A connection answers a ping.** The connection is alive: its count of unanswered pings goes back to zero. The phase stays. (`markAlive`)
- **An event for one Session: from its Harness, or its limit.** The Session's table takes it. The phase stays. (`routeSessionEvent`)
- **The listening server reports an error.** Goes to the failure report. The connections the Host has are still served. The phase stays. (`reportServerError`)
- **stop() is called.** Stops listening, so that the system refuses every new connection, and from now on refuses every upgrade and answers every request and attach with hostStopping. Gives every Session hostStops, which closes its process. When every Session is already settled, raises sessionsSettled. stop() returns the promise of a report. Leads to **closingSessions**. (`beginStop`)
- **Every Session is settled for the stop; The last connection has closed; The connection limit passes; The server has closed and no background work is left; The work limit passes.** Cannot happen: this step of the stop has not begun. If it comes anyway, it changes nothing and goes to the failure report. The phase stays. (`notYet`)

## The Host, in the phase closingSessions

- **A connection asks to become a WebSocket (the HTTP upgrade).** Refused with HTTP 503: the Host is stopping. The socket was accepted before listening ended, and its upgrade came after; this cell is why such a socket can never hold the stop open. The phase stays. (`refuseUpgradeStopping`)
- **A plain HTTP request arrives.** Answered with HTTP 426 and the header Upgrade: websocket: the Host speaks only WebSocket. The phase stays. (`answerUpgradeRequired`)
- **A valid request arrives on a connection; A valid attach arrives on a connection.** Answered with hostStopping if the connection is still open. Nothing changes. The phase stays. (`answerStopping`)
- **A frame arrives that is not a valid message.** Answered with invalidMessage, with the frame's id when one can be read (an id still open on the connection makes it a duplicateId), if the connection is still open. The connection stays open: one bad message ends only itself. The phase stays. (`refuseFrame`)
- **A frame, valid or not, carries an id still open on its connection.** Answered with invalidMessage in a response without an id, so that the open request still gets its one response with that id. The connection stays open. The phase stays. (`refuseDuplicateId`)
- **A connection breaks: a frame above the size limit, broken framing, or a reset.** The WebSocket library closes the connection itself (1009 for a frame above the size limit) before any of the frame reaches the Host, so nothing in the Host changes. The close follows as its own event. A Client that breaks its connection is no failure of the Host and is not reported. The phase stays. (`connectionBroke`)
- **A connection closes; it comes after every frame the connection sent before its close.** The connection leaves the Host's connections and is detached from every Session it was attached to. Answers it still waited for are dropped. Open permission requests stay. The phase stays. (`dropConnection`)
- **The heartbeat's interval passes.** A connection that has not answered the last two pings is cut off, and its close follows; its open permission requests stay. Every other connection gets a ping. A tick that comes more than one and a half intervals after the one before does nothing, neither ping nor cut, so that it counts no miss: the Mac slept, or the Host was busy. The phase stays. (`pingOrCut`)
- **A connection answers a ping.** The connection is alive: its count of unanswered pings goes back to zero. The phase stays. (`markAlive`)
- **An event for one Session: from its Harness, or its limit.** The Session's table takes it. The phase stays. (`routeSessionEvent`)
- **The listening server reports an error.** Goes to the failure report. The connections the Host has are still served. The phase stays. (`reportServerError`)
- **stop() is called.** The stop is under way or done: nothing starts again, and the caller gets a promise of the same report. The phase stays. (`sameStop`)
- **Every Session is settled for the stop.** Stops the heartbeat. Sends close 1001 "The Host is stopping." to every connection and starts the connection limit. No connection can join any more, because upgrades are refused. With no connection open, raises connectionsClosed at once. Leads to **closingConnections**. (`closeConnections`)
- **The last connection has closed; The connection limit passes; The server has closed and no background work is left; The work limit passes.** Cannot happen: this step of the stop has not begun. If it comes anyway, it changes nothing and goes to the failure report. The phase stays. (`notYet`)

## The Host, in the phase closingConnections

- **A connection asks to become a WebSocket (the HTTP upgrade).** Refused with HTTP 503: the Host is stopping. The socket was accepted before listening ended, and its upgrade came after; this cell is why such a socket can never hold the stop open. The phase stays. (`refuseUpgradeStopping`)
- **A plain HTTP request arrives.** Answered with HTTP 426 and the header Upgrade: websocket: the Host speaks only WebSocket. The phase stays. (`answerUpgradeRequired`)
- **A valid request arrives on a connection; A valid attach arrives on a connection.** Answered with hostStopping if the connection is still open. Nothing changes. The phase stays. (`answerStopping`)
- **A frame arrives that is not a valid message.** Answered with invalidMessage, with the frame's id when one can be read (an id still open on the connection makes it a duplicateId), if the connection is still open. The connection stays open: one bad message ends only itself. The phase stays. (`refuseFrame`)
- **A frame, valid or not, carries an id still open on its connection.** Answered with invalidMessage in a response without an id, so that the open request still gets its one response with that id. The connection stays open. The phase stays. (`refuseDuplicateId`)
- **A connection breaks: a frame above the size limit, broken framing, or a reset.** The WebSocket library closes the connection itself (1009 for a frame above the size limit) before any of the frame reaches the Host, so nothing in the Host changes. The close follows as its own event. A Client that breaks its connection is no failure of the Host and is not reported. The phase stays. (`connectionBroke`)
- **A connection closes; it comes after every frame the connection sent before its close.** The connection leaves the Host's connections and is detached from every Session. When it was the last, the Host raises connectionsClosed. The phase stays. (`dropClosingConnection`)
- **The heartbeat's interval passes.** The heartbeat stopped when the connections began to close. A tick still on its way is ignored. The phase stays. (`ignoreTick`)
- **A connection answers a ping.** The connection is alive: its count of unanswered pings goes back to zero. The phase stays. (`markAlive`)
- **An event for one Session: from its Harness, or its limit.** The Session's table takes it. A failure it shows can reach no Client any more, so it also goes to the failure report. The phase stays. (`routeSessionEventUnseen`)
- **The listening server reports an error.** Goes to the failure report. The connections the Host has are still served. The phase stays. (`reportServerError`)
- **stop() is called.** The stop is under way or done: nothing starts again, and the caller gets a promise of the same report. The phase stays. (`sameStop`)
- **Every Session is settled for the stop.** It belongs to a step of the stop that is already done: ignored. The phase stays. (`ignoreLate`)
- **The last connection has closed; The connection limit passes.** Cuts off every connection that has not finished its close and counts it as cut off. Destroys every socket that never became a WebSocket, and starts the work limit. The Host now waits for its server's close and for its background work. Leads to **finishingWork**. (`finishWork`)
- **The server has closed and no background work is left; The work limit passes.** Cannot happen: this step of the stop has not begun. If it comes anyway, it changes nothing and goes to the failure report. The phase stays. (`notYet`)

## The Host, in the phase finishingWork

- **A connection asks to become a WebSocket (the HTTP upgrade).** Refused with HTTP 503: the Host is stopping. The socket was accepted before listening ended, and its upgrade came after; this cell is why such a socket can never hold the stop open. The phase stays. (`refuseUpgradeStopping`)
- **A plain HTTP request arrives.** Answered with HTTP 426 and the header Upgrade: websocket: the Host speaks only WebSocket. The phase stays. (`answerUpgradeRequired`)
- **A valid request arrives on a connection; A valid attach arrives on a connection.** Answered with hostStopping if the connection is still open. Nothing changes. The phase stays. (`answerStopping`)
- **A frame arrives that is not a valid message.** Answered with invalidMessage, with the frame's id when one can be read (an id still open on the connection makes it a duplicateId), if the connection is still open. The connection stays open: one bad message ends only itself. The phase stays. (`refuseFrame`)
- **A frame, valid or not, carries an id still open on its connection.** Answered with invalidMessage in a response without an id, so that the open request still gets its one response with that id. The connection stays open. The phase stays. (`refuseDuplicateId`)
- **A connection breaks: a frame above the size limit, broken framing, or a reset.** The WebSocket library closes the connection itself (1009 for a frame above the size limit) before any of the frame reaches the Host, so nothing in the Host changes. The close follows as its own event. A Client that breaks its connection is no failure of the Host and is not reported. The phase stays. (`connectionBroke`)
- **A connection closes; it comes after every frame the connection sent before its close.** The connection leaves the Host's connections and is detached from every Session it was attached to. Answers it still waited for are dropped. Open permission requests stay. The phase stays. (`dropConnection`)
- **The heartbeat's interval passes.** The heartbeat stopped when the connections began to close. A tick still on its way is ignored. The phase stays. (`ignoreTick`)
- **A connection answers a ping.** The connection is alive: its count of unanswered pings goes back to zero. The phase stays. (`markAlive`)
- **An event for one Session: from its Harness, or its limit.** The Session's table takes it. A failure it shows can reach no Client any more, so it also goes to the failure report. The phase stays. (`routeSessionEventUnseen`)
- **The listening server reports an error.** Goes to the failure report. The connections the Host has are still served. The phase stays. (`reportServerError`)
- **stop() is called.** The stop is under way or done: nothing starts again, and the caller gets a promise of the same report. The phase stays. (`sameStop`)
- **Every Session is settled for the stop; The last connection has closed; The connection limit passes.** It belongs to a step of the stop that is already done: ignored. The phase stays. (`ignoreLate`)
- **The server has closed and no background work is left; The work limit passes.** Ends every timer and gives up reading every output that has not ended: the output is told that it is read no more, and nothing more of it is taken. stop() resolves with its report, made from what the Sessions are at this moment, so that a process whose end came while the connections closed or the work finished counts as ended: how long the stop took; which of the Sessions that had a process when the stop began (also one whose earlier close was not confirmed) ended, and which were not confirmed ended, with the reason; how many connections closed when the stop asked them to and how many were cut off (a Client that left earlier in the stop is in neither); and which background work had not settled when the work limit passed. Leads to **stopped**. (`finishStop`)

## The Host, in the phase stopped

- **A connection asks to become a WebSocket (the HTTP upgrade).** Cannot happen: after the stop the Host no longer listens. If an upgrade comes anyway, its socket is destroyed, nothing else changes, and it goes to the failure report. The phase stays. (`destroyUpgradeAfterStop`)
- **A plain HTTP request arrives; A valid request arrives on a connection; A valid attach arrives on a connection; A frame arrives that is not a valid message; A frame, valid or not, carries an id still open on its connection; A connection breaks: a frame above the size limit, broken framing, or a reset; A connection closes; it comes after every frame the connection sent before its close; The heartbeat's interval passes; A connection answers a ping; The listening server reports an error; Every Session is settled for the stop; The last connection has closed; The connection limit passes; The server has closed and no background work is left; The work limit passes.** Cannot happen: after the stop the Host has no socket and no timer. If it comes anyway, nothing changes, and it goes to the failure report. The phase stays. (`afterStop`)
- **An event for one Session: from its Harness, or its limit.** The Host has stopped and acts no more. It can only come from background work that had not settled when the report was made, such as an interrupt that fails late, which the report names. Dropped. The phase stays. (`dropAfterStop`)
- **stop() is called.** The stop is under way or done: nothing starts again, and the caller gets a promise of the same report. The phase stays. (`sameStop`)
