# Prior art for the contract: how T3 Code and Orca define the messages between window and background process

> **Note from the lead of ticket 2 (issue 25, "The contract, and the test Client"), 13 December 2026.** An `investigator` wrote this report for the lead and the developer before they planned the contract package. It is kept here in full; only this note and the heading above were added, and one path of Daniel's home folder was shortened. The scripts and raw logs it names under `/tmp/t25/investigator/` were scratch files on Daniel's Mac and are not kept. What the ticket took from it: bounded parts instead of one large message, the Session's name in every item of a stream, an invalid message answered instead of a closed connection, and a failed message that ends only its own request. What the ticket left for later is in the notes on issue 26.


Investigated 13 December 2026 on this Mac. Installed apps: T3 Code (Beta) 0.1.15 and Orca 1.4.299. Source: the clones in `~/Projekte/dm_bench-reference/` at the pinned commits (t3code `909192d8`, orca `cf150aa2`); paths below are relative to each clone. Scripts and raw logs are in `/tmp/t25/investigator/` (`t3/…`, `orca/…`).

Labels: **Observed** (run and seen, with the log file), **Read** (file:line), **Inferred** (my conclusion).

## What is new compared with the repository's research

- T3's wire format is Effect RPC's own JSON message set (`Request`, `Chunk`, `Exit`, `Ack`, `Interrupt`, `Ping`, `Pong`, `Defect`). It is now Observed, not only Read.
- T3 answers a malformed message and keeps the socket open. It closes the socket only for a frame above 100 MiB.
- T3 cuts a large message into 48 KiB parts, and the window reassembles them.
- Orca's window does not bypass the RPC layer. Its IPC call `runtime:call` feeds the same dispatcher, the same method table and the same Zod parameter checks as the CLI and the phone. Only the transport differs. This refines `docs/research/host-stack.md` §3.
- Orca's WebSocket accepts nothing before an end-to-end-encrypted handshake.

## 1. The envelope

**T3 Code.** T3 uses Effect RPC over the WebSocket `ws://127.0.0.1:3773/ws`. Every message is one JSON object with a `_tag`.
- **Request** from the window: `_tag:"Request"`, `id` (a number), `tag` (the method name, e.g. `orchestration.subscribeThread`), `payload`, `headers` (array), and optional `traceId`/`spanId`/`sampled`. Read: `.repos/effect/packages/effect/src/rpc/RpcMessage.ts:76-86`. (`.repos/effect` is a vendored Effect 4.1.6; the app pins 4.2.0, and the observed frames match it.)
- **Answers.** A one-shot answer is `{_tag:"Exit", requestId, exit:{_tag:"Success", value}}`. A stream item is `{_tag:"Chunk", requestId, values:[…]}`. A pushed event is a Chunk on a subscription the window opened earlier: there is no unsolicited event type. Read: `RpcMessage.ts:265-324`.
- **Control messages.** `Ack {requestId}` for flow control, `Interrupt {requestId}` to cancel, and `Ping`/`Pong`.
- **Matching** is by `requestId` = request `id`.
- **Ids** come from one counter per process, starting at 0. Read: `RpcClient.ts:208,262`.
- **Observed** (`t3/frames-reload.jsonl`, CDP capture of the real window after a reload):
  - The connect URL carries `wsTicket` (a 5-minute ticket fetched with a bearer token from `POST /api/auth/websocket-ticket/rpc`), `orchestrationProtocol=2`, `clientCapabilities=…`, `frameParts=1` and `ackWindow=4`.
  - The first frames out are requests 0 and 1: `subscribeServerConfig` and `orchestration.subscribeShell {afterSequence:7177, httpSnapshotFallback, requestCompletionMarker, …}`.
  - The first state in is a Chunk on request 1 holding `{kind:"snapshot", snapshot:{snapshotSequence:7177, projects:[…]}}`, then `{kind:"synchronized"}`.
  - Request/response: `{"_tag":"Request","id":6,"tag":"assets.createUrl",…}` was answered by `{"_tag":"Exit","requestId":6,"exit":{"_tag":"Success","value":{…}}}`.
  - Pushed event: `{"_tag":"Chunk","requestId":0,"values":[{"version":1,"type":"hostPressureUpdated",…}]}`, followed by the window's `{"_tag":"Ack","requestId":0}`.
  - `Ping`/`Pong` every ~10 s.

**Orca.** Orca has a hand-written envelope, the same on every transport. Read: `src/main/runtime/rpc/core.ts:94-138`.
- **Request:** `id` (string), `authToken`, `method`, `params`, optional `stream:true`, plus several optional routing fields (`orchestrationContractVersion`, `executionHost`, …).
- **Response:** `{id, ok:true, result, streaming?:true, _meta:{runtimeId}}` or `{id, ok:false, error:{code, message, data?}, _meta}`.
- **Stream item:** a success response with the same `id` and `streaming:true`, one per item.
- **Keepalive:** `{_keepalive:true}`.
- **Ids:** the CLI makes a `randomUUID()` per request. Read: `src/cli/runtime/connection/transport.ts:74`.
- **Observed** (`orca/unix-probe.log`, Unix socket = the CLI path, NDJSON):
  - `{"id":"r1","authToken":…,"method":"status.get","params":{"probe":true}}` was answered by `{"id":"r1","ok":true,"result":{"runtimeId":…,"graphStatus":"ready"},"_meta":{"runtimeId":…}}`.
- **Observed** (`orca/ipc-probe.log`, the window's IPC path driven through CDP):
  - Every unary call from the window carries the fixed id `"desktop-ipc"`. Electron's `invoke` does the matching, not the id. Read: `src/main/ipc/runtime.ts:148`.
  - A subscription gets the id `desktop-<uuid>` (`src/preload/api/runtime/runtime-bridge.ts:33`), and every stream item repeats it.

## 2. Failures

**T3 Code.** A failed request is an `Exit` whose `exit` is `{_tag:"Failure", cause:[…]}`. A cause entry is one of three:
- `Fail` with a **typed error**. Each method declares its error union in the contract, e.g. dispatchCommand: `OrchestrationV2DispatchCommandError | EnvironmentAuthorizationError` (`packages/contracts/src/rpc.ts:2309-2313`). These are tagged classes with fields (`EnvironmentAuthorizationError {message, requiredScope}`, `packages/contracts/src/auth.ts:448-455`).
- `Die` with a free-text **defect**.
- `Interrupt`.

Protocol-level trouble is a separate message, `{_tag:"Defect", defect}`, that names no request.

**Observed** (`t3/invalid-probe-A.log`). A wrong payload type gives `Exit … Failure … [{_tag:"Die", defect:"Expected string\n  at [\"threadId\"]"}]`. That is an untyped `Die` with a formatted string, not a typed error.
- **Dropped connection, client side.** Every pending request fails with a transport error. Read: `RpcClient.ts:1296-1310,1400-1410`.
- **Dropped connection, server side.** The server interrupts the handlers. Read: `apps/server/src/terminal/OutputProtocol.ts:84-85`.
- **No replay after reconnecting.** T3 does not resend requests after a reconnect: "Reconnection never auto-replays mutations—retry and idempotency belong to each operation" (`docs/internals/09_connection-runtime.md`, last line). A dispatched command carries a `commandId`, and receipts are stored with it (`docs/internals/01_architecture.md:33-37`).

**Orca.** A failure is `ok:false` with a **string code** and a message, plus optional `data`. The codes form a large, open set of string constants, not a closed union:
- The dispatcher maps exception classes to codes (`src/main/runtime/rpc/responses/dispatcher-error-response.ts:37-72`, `rpc-response.ts:1-60` imports dozens of code constants).
- Observed codes: `invalid_argument`, `method_not_found`, `bad_request`, `unauthorized`, `request_too_large`, `method_not_supported`.

When a connection drops:
- **Unix socket:** closing it aborts every in-flight dispatch (`src/main/runtime/rpc/transports/unix-socket-transport.ts:115`).
- **Sends:** `agentSession.send` carries a mutation envelope `{sessionId, clientOperationId, expectedRuntimeFence, payloadFingerprint}` and an optional `retryUnknown:true`. A client can retry a send whose fate it does not know (`src/shared/rpc-contract/structured-agent-session/structured-agent-session-mutation-envelope.ts`, `…-core-params.ts:101-131`).
- **CLI:** the CLI tells agents to "retry with the request ID this error names" (`src/cli/runtime/connection/transport.ts:24-28`).

## 3. Checking on both sides

**T3 Code.**
- **Server.** The server decodes every request payload against the method's schema before the handler runs. Failures follow the rules below. Read: `RpcServer.ts:960-1042`. Observed in `t3/invalid-probe-A.log`; the socket stayed open (readyState 1) after every case, and the next valid request was answered:
  - **Valid envelope, wrong field:** an `Exit` Failure/`Die` with the schema message, for that request only.
  - **Unknown method:** an `Exit` Failure/`Die` "Unknown request tag: no.such.method".
  - **Missing id:** a `Defect` "Invalid request id: undefined", not tied to any request.
  - **Unknown `_tag`:** a `Defect` "Unknown request tag: Bogus".
  - **Not JSON:** a `Defect` carrying the SyntaxError.
  - **Duplicate id:** answered again, with no refusal.
- **Window.** The window decodes every answer against the method's success and error schemas. Read only, because I could not inject a bad frame into the window:
  - A Chunk that fails to decode ends only its own request, and the client sends `Interrupt` (`RpcClient.ts:749-776`).
  - An `Exit` that fails to decode fails that request (`RpcClient.ts:785-797`).
  - An undecodable frame fails **every** pending request (`RpcClient.ts:1314-1349`), and so does a `Defect` (`RpcClient.ts:800-803`).
  - Thread events of an unknown type become `unknown-event` and still advance the cursor (`packages/contracts/src/orchestrationV2.ts:4961-4990`).

**Orca.**
- **Server parsing.** The server parses JSON, checks `id`, `method` and the token by hand (`src/main/runtime/rpc/server/runtime-rpc-request-admission.ts:219-242`), then checks `params` with the method's Zod schema (`src/main/runtime/rpc/dispatch/dispatcher-request-parsing.ts:19-23`). Most schemas are `.strict()`.
- **Server answers.** Each case is answered with an error response, and the connection stays open. Observed (`orca/unix-probe.log`, `orca/ipc-probe.log`):
  - Wrong field type: `invalid_argument` "Missing repo selector" / "Invalid option: expected one of \"tail\"|\"before\"|\"after\"".
  - Extra field: `invalid_argument` "Unrecognized key: \"bogus\"".
  - Unknown method: `method_not_found`.
  - Missing or numeric id: `bad_request` with `id:"unknown"`.
  - Not JSON: `bad_request` "Invalid JSON request".
  - Wrong token: `unauthorized`.
  - Duplicate id: answered again.
- **WebSocket (phone path).** Anything that is not the E2EE handshake closes the socket. Observed (`orca/ws-probe.log`):
  - A plain JSON request is closed with 4001 "Invalid e2ee_hello".
  - Text that is not JSON is closed with 4001 "Invalid handshake message".
  - A bad key is closed with 4001 "Invalid public key".
  - Silence for 10 s ends in a terminate.
  - Read: `src/main/runtime/rpc/mobile/e2ee/e2ee-channel.ts:110-234`.
- **Client side, the CLI.** The CLI checks only the envelope (`RuntimeRpcEnvelopeSchema`, `src/shared/remote-runtime/rpc/runtime-rpc-envelope.ts:8-62`): "callers remain responsible for TResult's shape" (`src/cli/runtime/connection/transport.ts:179`). A bad frame fails that call with `invalid_runtime_response`.
- **Client side, the window.** The window does **not** check stream results: it casts them, with the comment "unchecked as before" (`src/renderer/src/runtime/native-chat/requests/structured-agent-session-subscriptions.ts:26-28`).
- **Client side, the phone.** The phone has a lint rule against unchecked `z.custom<T>()`, because it "must check desktop data it types" (`config/ast-grep/rules/mobile-no-unchecked-zod-custom.yml`).

## 4. Bringing a late window up to date

**T3 Code.**
- **The cursor.** A thread subscription takes an optional `afterSequence` (`orchestrationV2.ts:4872-4890`). The stream items are `snapshot {snapshotSequence, projection, historyCursor?, hasMoreHistory?}`, `event {sequence, event}`, `text-delta {sequence, …}`, `synchronized` and `unknown-event` (`orchestrationV2.ts:5033-5057`).
- **Replay or snapshot.** The server replays only when the cursor is inside the retained log, at most 128 events and 1 MiB of payload. Otherwise it sends a snapshot. Read: `apps/server/src/ws.ts:1566-1620`, `apps/server/src/orchestration-v2/ThreadStream.ts:31-40`.
- **Overlap.** The server subscribes before it reads the log, and clients drop duplicates by sequence (`ws.ts:1554`).
- **Numbering.** The shell's `snapshotSequence` was 7177 and a thread's was 6514 in the same capture, so the sequence looks global per environment, not per thread (Inferred).
- **Observed** (`t3/thread-probe.log`, own socket, one thread):
  - At its own last sequence, the server sends only `synchronized`.
  - At 0, at last+100000, and even at last−5 (that part of the log had been pruned), it sends a full snapshot.
- **Gaps.** A gap is never surfaced as an error: the server falls back to a snapshot. The client keeps a "gap" only for history it skipped on purpose (`docs/internals/16_performance-regressions.md:44-50`).

**Orca.**
- **The cursor.** A session subscription takes `cursor {epoch, sequence}`. Read: `src/shared/rpc-contract/structured-agent-session/structured-agent-session-subscribe-params.ts`, `…-identifiers.ts:17-24`.
- **The stream.** It yields `snapshot {sessionId, page, fence}`, then `batch {sessionId, batch:{cursor, items, removedItemIds, submissions}}`, `reset {sessionId, reset, page, fence}` and `end` (`src/shared/agent-session/agent-session-wire.ts:155-206`).
- **What a batch carries.** Batches carry "cursor-qualified current reduced states, not deltas, so duplicate batches converge" (`agent-session-wire.ts:147`). Each row has `itemId` and `revision`.
- **Sequence and epoch.** The sequence is per session journal. The `epoch` changes when the journal is rebuilt. `fence` is the ownership generation of the session.
- **Reset reasons:** `epoch_changed`, `cursor_ahead`, `cursor_compacted`, `journal_gap`, `schema_unreadable` (`src/shared/agent-session/journal/agent-session-journal-types.ts:478-483`). Every reset carries a bounded tail page, so recovery needs no second call (`agent-session-wire.ts:133-140`).
- **Observed** (`orca/ipc-probe.log`):
  - A subscription without a cursor gets `snapshot` and then two `batch` frames, each naming `sessionId`.
  - With a wrong epoch, the first item is `reset` with `"reset":"epoch_changed"` and a fresh page.

## 5. Large state

**T3 Code.** These are three separate mechanisms.
1. **Bounded snapshots and pages.**
   - A client that sends `acceptBoundedSnapshot` gets a window of the thread plus an opaque `historyCursor`, and pages older history on request.
   - The page policy is 10 user turns or 75 items or 500 turn items, and at most 1 MiB encoded (`apps/server/src/orchestration-v2/threadHistoryPaging.ts:26-32`). Older pages may reach 2 MiB.
   - Observed (`t3/thread-probe.log`): one thread with 106 turn items. The full snapshot was **846,980 chars in one message**. The bounded snapshot was about 140 KB, with 23 turn items, `hasMoreHistory:true` and a 242-char cursor.
2. **`splitLargeSocketFrames`.**
   - When the client sets `frameParts=1`, the server cuts any text frame above 48 KiB into parts. Each part except the last starts with U+001E.
   - The client joins them, and counts each part as a sign of life (`packages/shared/src/socketFrameParts.ts:17-63,79-101`; server hook `ws.ts:4882-4891`).
   - It exists so that a large message on a slow link (4,000 B/s) does not trip the 15 s liveness timeout (PR #23758, issue #23731).
   - Observed: the same 847 KB snapshot came as 17 parts of ~49 KB plus a 13 KB tail. The config snapshot came as 49,151 + 42,252 chars.
   - It does not reduce what one message may hold; the whole message is still built and held in memory (Inferred).
3. **Ack window.**
   - Streams wait for the client's `Ack` before sending more. A window allows at most 8 chunks in flight. Terminal streams also cap at 64 KiB in flight.
   - `ackWindow=4` lets the client send one Ack per 4 chunks (`apps/server/src/terminal/OutputProtocol.ts:17-31,75-167`, PR #48440).
   - This is flow control per stream, not a size limit.
4. **Size limit.** There is no limit of T3's own; the default of the `ws` library applies. Observed (`t3/size-probe.log`): a 99.9 MiB frame was answered, and a 100.1 MiB frame closed the socket with **1009**. The server sets only `perMessageDeflate` (`apps/server/src/server.ts:440`).

**Orca.**
- **Pages.** History comes in pages: tail/before/after, 40 rows by default, 75 when a desktop chat opens, at most 200 (`agent-session-wire.ts:57-67`). Pages are byte-bounded: at most 2 MiB, and 1 MiB for the first window (`src/main/native-chat/agent-session-wire/publication/history/agent-session-history-page-bounds.ts:27-37`).
- **Shortened rows.** A row cut to fit is marked `shortened:true`, and the whole row is fetched with `agentSession.item` (`agent-session-journal-types.ts:368-370`).
- **Limits:**
  - Inbound frames: 1 MiB, enforced by `ws` `maxPayload`. Observed: 1.5 MiB closed with 1009 (`orca/ws-probe.log`).
  - On the Unix socket, 1 MiB per line. Observed: 1.5 MiB was answered with `request_too_large` and the socket closed (`orca/unix-probe.log`).
  - Outbound JSON: 4 MiB (`src/shared/remote-runtime/remote-runtime-memory-limits.ts:7-10`).
- **Oversized replies.** A larger reply becomes a per-request error `reply_too_large`. A client that advertises `rpc.staged-reply.v1` instead gets `reply_staged` with a handle, and reads the reply in 1 Mi-char parts through `rpc.readStagedReply`, up to 64 MiB (`src/shared/remote-runtime/rpc/runtime-rpc-staged-reply.ts:4-36`; `src/main/runtime/rpc/server/runtime-rpc-reply-size-limit.ts`).

**Against our 34.8 MB.** Neither app sends a whole conversation as one message by default. T3's full snapshot path (847 KB for 106 items) would put our biggest Session far above its own 1 MiB page budget (Inferred).

## 6. The session's name in each message

**T3 Code.**
- **Requests:** every request payload names `threadId`, for example `subscribeThread`, `message.dispatch` and `runtime-request.respond` (`orchestrationV2.ts:4011-4045,4148-4161,4872`).
- **Stream items:** they are tied to the thread only through `requestId`. The `Chunk` envelope names no thread.
- **Inside a stream:** a domain event carries `threadId` in its base (`orchestrationV2.ts:2397-2409`). A `text-delta` or `snapshot` item does not; it names only a message or item id.

**Orca.**
- **Requests:** every request names `sessionId`, either directly or inside the mutation envelope.
- **Stream items:** every `snapshot`, `batch` and `reset` repeats `sessionId` (Observed, `orca/ipc-probe.log`), on top of the subscription id in the envelope.

## 7. A prompt

**T3 Code.** `message.dispatch` takes `text` (a string) plus `attachments`, a list of typed **references**: `image` or `file` with `{id, name, mimeType, sizeBytes}`, and an "unknown" kind for forward compatibility (`orchestrationV2.ts:4011-4045`; `packages/contracts/src/chatAttachment.ts:151-241`). Image bytes are uploaded separately as a data URL (`chatAttachment.ts:224-235`).

**Orca.** A send has a `body {kind:"message", role:"user", blocks:[…], skills?}`:
- The blocks are a discriminated union: `text {text}` or `image-ref {path | url, alt?}`.
- A body holds 1–64 blocks and at most 256 KiB.
- A comment explains why role is `user` only: clients may never forge assistant or tool content into another client's timeline.
- Read: `src/shared/rpc-contract/structured-agent-session/structured-agent-session-message-params.ts:10-63`.

## 8. The answer to a permission request

**T3 Code.** `runtime-request.respond` has these fields (`orchestrationV2.ts:4148-4161`; `packages/contracts/src/providerPolicy.ts:58-64`):
- `commandId`, `threadId` and `requestId`.
- `decision?`: one of `accept`, `acceptForSession`, `acceptAlways`, `decline`, `cancel`. This is where the **scope** lives.
- `feedback?` (string): the **note**.
- `answers?` and `attachmentsByQuestionId?`, for questions.
- The server stamps `createdBy` and `creationSource`.

**Orca.** `agentSession.respondToApproval` has these fields (`structured-agent-session-core-params.ts:219-231`):
- `envelope`.
- `itemId` and `expectedRevision`: a compare-and-set against the card the user saw.
- `optionId`.
- `feedback?`: the decline words, at most a fixed length.

The **scope** is carried by the option: the host offers options, each with an `intent` of `allow_once`, `allow_always`, `reject_once` or `reject_always`. For Claude the options are `allow`, `allowForSession` ("Allow for this session") and `deny` (`src/main/claude/structured/journal/claude-structured-prompt-items.ts:20-24`; `agent-session-journal-types.ts:170-175`).

## 9. What the window is shown

Neither contract holds Claude Code's SDK types. There are no imports of `@anthropic-ai/claude-agent-sdk` in `packages/contracts` (T3) or in `src/shared` (Orca); I checked by grep. Both translate provider output into item kinds of their own.

- **T3 turn items** (`orchestrationV2.ts:2118-2396`): `user_message`, `assistant_message`, `reasoning`, `proposed_plan`, `todo_list`, `user_input_request`, `approval_request`, `file_change`, `command_execution`, `file_search`, `web_search`, `dynamic_tool`, `subagent`, `checkpoint`, `compaction`, `error`, `system_notice`, `notification`, `run_interrupt_request`/`_result`, `handoff`, `fork`, `run`, `node`, `provider_thread`, `thread_created`.
- **Orca journal rows** (`agent-session-journal-types.ts:312-320`): `message`, `tool-call`, `diff`, `approval`, `question`, `status`, `turn`, and Orca cards (agent start, handoff, …). Each row has `itemId`, `revision`, `sequence` and `turnScope`.

## 10. Keeping the contract clean

**T3 Code.**
- **Dependencies.** `packages/contracts/package.json` declares only `effect`, and pnpm's strict layout blocks undeclared packages (Inferred).
- **Imports.** The sources import only `effect/*` and relative files. But they include `effect/http`, `effect/http-api` and `effect/rpc`, not only schemas (I counted with grep).
- **Checks.** No lint or boundary rule restricts what `packages/contracts` imports. The only contracts-specific rule bans APIs that Hermes lacks (`vite.config.ts:886-893`). Knip lists the package for unused exports (`scripts/knip-check.ts:25`).

**Orca.**
- **No single contract package.** Parameter schemas (Zod) live in `src/shared/rpc-contract/`. The output types are plain TypeScript in `src/shared/agent-session/`, and nothing checks them at run time.
- **Imports.** In these folders, 220 imports are `zod`, and a few are `react`, `node:fs` or `node:child_process`. For example, `src/shared/agent-session/view/use-agent-session-mcp-panel.ts` imports React. Two files in `src/shared` import from `src/main`.
- **Checks.** Orca has import-boundary checks (`config/scripts/static-analysis/process-boundaries/`), but none keeps the contract folders pure.

## 11. Versioning

**T3 Code.**
- **The version.** The client sends `orchestrationProtocol=2` in the URL. The server refuses a mismatch at the upgrade (`ws.ts:4754-4764`, `packages/contracts/src/environment.ts:15-18`).
- **Observed** (`t3/invalid-probe.log`, B): `orchestrationProtocol=1` got **HTTP 426** `{"code":"orchestration_protocol_incompatible","message":"Update this client to one that supports orchestration protocol 2.",…}`. Without a ticket, the server answered HTTP 401 `EnvironmentAuthInvalidError … missing_credential`.
- **Capabilities.** Below the version, additive features travel as flags:
  - `clientCapabilities` in the URL, and `accept*` flags in subscribe payloads (`orchestrationV2.ts:4875-4888`).
  - The server answers with a `capabilities` object in its `welcome` event (Observed: `orchestrationProtocolVersion:2`, `capabilities:{…}`).
  - Unknown variants are tolerated (`ForwardCompatibleUnion`, `ChatUnknownAttachment`).

**Orca.**
- **The versions.** `RUNTIME_PROTOCOL_VERSION = 3`, with the oldest compatible client and server both at 2 (`src/shared/remote-runtime/protocol/protocol-version.ts:52-58`). The comment there states the rule: bump only for removed methods, required params, changed meaning, framing or auth; everything else is additive.
- **What a client does.** A client compares the versions and blocks with "client-too-old" or "server-too-old" (`src/shared/remote-runtime/protocol/protocol-compat.ts`).
- **Observed** (`orca/status-get.log`): `status.get` returns `protocolVersion:3`, `runtimeProtocolVersion`, `minCompatibleRuntimeClientVersion` and **467 capability strings** such as `agent-session.send-options.v1`. Most wire fields are optional "for mixed-version readers" (`agent-session-wire.ts:18`).
- **The window.** It is assumed always current: "The renderer ships with this main process, so it always speaks the current contract" (`src/main/ipc/runtime.ts:150`).

## 12. Test equipment

**T3 Code.** T3 has three kinds of equipment (Read):
- **In-memory server.** `RpcServer.makeNoSerialization` takes an `onFromServer` callback that pushes every answer into a `Queue`. The test writes raw request objects with `server.write(0, {_tag:"Request", id, tag, payload, headers})`, so it can send any payload, valid or not, and waits with `Queue.take` (`apps/server/src/ws.test.ts:1977-2016`). A hand-built `RpcServer.Protocol` does the same with JSON serialization (`ws.test.ts:5177-5230`).
- **Fake socket for the client.** `TestWebSocket` keeps `sent: string[]` and a `sentChanges` queue that the test waits on. Its `serverMessage(data)` pushes any frame, including a `Defect` or a Pong (`packages/client-runtime/src/rpc/session.test.ts:64-117,473,782`).
- **Real socket.** A server is started on port 0, and a real `WebSocket` connects to it (`ws.test.ts:1780-1812`).

Their testing doc forbids sleeps, polling and per-test timeouts: tests await a `Deferred` or a queue (`docs/internals/15_testing.md`, "Waiting for work"). I found no test that sends a non-JSON frame.

**Orca.**
- **NDJSON helpers.** `sendRequest` and `openFramedSession` open the Unix socket, write one JSON line and collect the frames until a non-keepalive frame arrives (`src/main/runtime/rpc/server/runtime-rpc-test-harness.ts:7-80`).
- **Stand-ins.** There are stand-ins for relay cells (`src/main/runtime/rpc/testing/relay-cell-stand-in.ts`, `relay-protocol-cell-stand-in.ts`).
- **Policy.** Orca's AGENTS.md calls unit tests "the exception" and relies on running the app (see `docs/research/orca.md` §1.4).

## What this means for our contract

1. **Every message is a schema, names its Session; a prompt is blocks; the permission answer has fields; failure is a typed result.**
   - *Session name.* Orca repeats `sessionId` in every stream item. T3 relies on the subscription. Orca's way fits "every message names its Session".
   - *Prompt.* Orca's `blocks` union (text / image-ref, with a byte cap and a block cap) is the closer model; T3 uses a string plus attachment references.
   - *Permission answer.* Both carry a note (`feedback`). T3 puts the scope into the decision literal (`acceptForSession`, `acceptAlways`). Orca puts it into a host-offered option with an `intent`. Orca also adds `expectedRevision`, so a stale card cannot be answered.
   - *Typed failure, where they differ from ADR 0009.* T3 types failures per method but answers schema failures as an untyped `Die` string. Orca uses open string codes. Neither has a closed failure union. Our "typed result" asks for more than either, including for invalid input (Inferred).
2. **One response per id; attach, snapshot and event.**
   - Both match by id, and neither refuses a reused id (Observed). Our "exactly one response" needs the Host to refuse or ignore a second request with a live id.
   - Both match ADR 0009's attach → snapshot → event: T3 with `afterSequence` and a snapshot fallback, Orca with `{epoch, sequence}` and `reset`.
   - Orca's `epoch` plus named reset reasons answer "what if the Host's numbering restarted", which a bare sequence number cannot.
   - Both send a "you are now current" marker: T3 `synchronized`, Orca the first `batch` after `snapshot`.
3. **No message above the size limit to bring a Client up to date.**
   - Orca fits this criterion: bounded pages, a fixed outbound cap, a per-request `reply_too_large`, and staged replies read in parts.
   - T3 shows the risk. Its full snapshot is one message (847 KB for 106 items), and splitting frames only hides the size from the liveness timer.
   - For us: the snapshot itself should be a bounded window with a cursor, with older history on request. Splitting one oversized message into frames is the weaker answer (Inferred).
4. **Invalid messages refused on both sides.**
   - Both servers answer an invalid request and keep the socket open, which is a good model.
   - On the client side, T3 decodes every answer. Orca's window does not check its stream results, and its CLI checks only the envelope.
   - T3/Effect's choice to fail all pending requests on one undecodable frame or `Defect` is a design to avoid, or to choose on purpose.
5. **Contract imports only Zod, with a check.** Neither has such a check. Our rule is stricter than both. T3's contracts even import HTTP and RPC modules.
6. **What a Client is shown, without Claude Code's shapes.** Both define their own item kinds and translate in the background process. This matches our criterion.

## Traps (theirs, with evidence)

- **One large message on a slow link loops the reconnect.** A big config snapshot at 4,000 B/s tripped the 15 s liveness timeout until frames were split (T3 issue #23731, PR #23758). Opening a large thread caused a reconnect loop when the snapshot query took 29 s (T3 issue #15365). The maintainers' closing note: "Anchored snapshots remain uncapped."
- **A reply over the limit closed the whole socket.** Before Orca 1.4.224, a reply above 4 MiB closed the socket with 1013 and failed every sibling call. It became a per-request `reply_too_large` (Orca issue #28254, which cites #26624). Paging was still missing at the caller.
- **Default fatal defects.** "Default socket-level Defect frames end every pending client request" (T3 `ws.ts:4725`); T3 switched them off with `disableFatalDefects`. The client still clears all pending requests on a `Defect` (`RpcClient.ts:800-803`).
- **One multiplexed socket with FIFO output.** Bulk replies starve liveness probes and chat sends (Orca issue #59226: 8 MiB send buffer, no priority lane).
- **Drift between copies of shared code.** The Orca mobile app copied `src/shared` helpers instead of importing them, and the copies drifted (Orca issue #10950). This supports one contract package imported by every Client.
- **Unchecked results in the window.** Orca casts stream frames to types with the comment "unchecked as before" (`structured-agent-session-subscriptions.ts:27`).
- **Version creep.** Orca carries 467 capability strings, and most wire fields are optional "for older hosts". T3 has many `accept*` flags in one subscribe payload. Both grew from additive-only versioning.
- **Every surface has to be updated.** T3's AGENTS.md: the most common defect is a change that works on one path and is missing on others. Orca's window, CLI and phone share one dispatcher, but its window and phone check messages differently.

## Not established

- **Window side refusing an invalid message.** I could not observe this in either app: I found no way to inject a bad frame into a running window without a man-in-the-middle proxy. Both answers are Read only.
- **Orca's WebSocket past the handshake.** Valid RPC over Orca's WebSocket would need pairing a device (a pairing offer, then the tweetnacl E2EE handshake). That would add a paired device to Daniel's Orca, so I stopped at the handshake. Orca's RPC envelope, its errors and its stream frames were observed on the Unix socket (the CLI path) and on the window's IPC path instead.
- **A live pushed event inside a conversation.** For example `turn-item.updated` in T3 or a `batch` with rows in Orca. Getting one needs an agent turn; the questions did not require one. The pushed events I observed are config, host-pressure, lifecycle and empty-batch frames.
- **A request in flight when the connection drops.** I did not observe the server side for either app. The text above is Read.
- **Orca's only session was empty.** Its one structured session has no rows, so I could not observe Orca's paging of a large history.
- **Why T3's resume at last−5 got a snapshot.** I did not check whether pruning or a thread-create event in the window caused it; the source allows both.

## What I did outside the scratch folder, and what is left

- **Apps.** I started T3 Code (Beta) with `--remote-debugging-port=9333` and Orca with `--remote-debugging-port=9334`, after an ordinary start and quit of Orca. Neither main app was running before. I quit both at the end with `osascript … quit`. Orca's terminal daemon processes (pids 48618 and 48970) were running before I started and still run; I did not touch them.
- **T3 window.** It was reloaded about six times through CDP. I read its bearer token in memory to mint WebSocket tickets, and saved neither.
- **T3 server.** My test sockets made ~15 connections and sent only reads (`preview.list`, `subscribeServerLifecycle`, `orchestration.subscribeThread`), plus invalid frames and frames of 99.9 MiB, 100.1 MiB and 120 MiB. T3 will have recorded these as connects and disconnects of the desktop-bootstrap session, in its logs under `~/.t3/userdata/logs`, and possibly as anonymous usage events, since T3 sends product analytics.
- **Orca.** It received the same kind of reads and invalid frames over its Unix socket, its WebSocket on 6768 and the window IPC, including one subscription left open until the quit. Orca rewrote `~/Library/Application Support/orca/DevToolsActivePort` (port 9334) and created and removed `orca-runtime.json`. Its logs will show the rejected WebSocket handshakes.
- **Database copies.** I copied `~/.t3/userdata/statev2.sqlite` and Orca's `agent-session-domain.db` read-only into the scratch folder to find ids, then deleted the copies. The scratch logs contain project paths, thread and session ids, and the T3 environment label. The one `wsTicket` in `t3/frames-reload.jsonl` is redacted, and it had a 5-minute expiry anyway.
- **Nothing else.** I answered no dialogs, used no keychain, made no change in the repository, and did not pull the reference clones.
