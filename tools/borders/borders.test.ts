import { describe, expect, it } from "vitest";
import { refusalsIn } from "./cruise-fixture.ts";

describe("the border between the Host and the Client", () => {
  it("refuse a Host file that imports a type from the Client", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/client/src/index.ts": "export interface Sidebar { readonly width: number }\n",
      "packages/host/src/index.ts":
        'import type { Sidebar } from "@dm-bench/client";\nexport type Seen = Sidebar;\n',
    });

    expect(refusals).toStrictEqual([
      "host-and-client-meet-only-in-the-contract: packages/host/src/index.ts -> packages/client/src/index.ts",
    ]);
  });

  it("refuse a Client file that imports from the Host", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/client/src/index.ts":
        'import { startHost } from "../../host/src/index.ts";\nstartHost();\n',
      "packages/host/src/index.ts": "export const startHost = (): void => {};\n",
    });

    expect(refusals).toStrictEqual([
      "host-and-client-meet-only-in-the-contract: packages/client/src/index.ts -> packages/host/src/index.ts",
    ]);
  });

  it("accept a Host and a Client that both import the contract", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/client/src/index.ts":
        'import type { Prompt } from "@dm-bench/contract";\nexport type Sent = Prompt;\n',
      "packages/contract/src/index.ts": "export interface Prompt { readonly text: string }\n",
      "packages/host/src/index.ts":
        'import type { Prompt } from "@dm-bench/contract";\nexport type Received = Prompt;\n',
    });

    expect(refusals).toStrictEqual([]);
  });
});

describe("the border around the Claude Code SDK and around Electron", () => {
  it("refuse an import of a type from the Claude Code SDK outside the Host's Harness module", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/host/src/harness/claude-code.ts":
        'import { query } from "@anthropic-ai/claude-agent-sdk";\nexport const run = query;\n',
      "packages/host/src/sessions/session.ts":
        'import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";\nexport type Stored = SDKMessage;\n',
      "record.ts":
        'import type { Options } from "@anthropic-ai/claude-agent-sdk";\nexport type Used = Options;\n',
    });

    expect(refusals).toStrictEqual([
      "only-the-harness-module-imports-the-claude-code-sdk: packages/host/src/sessions/session.ts -> node_modules/@anthropic-ai/claude-agent-sdk/index.js",
      "only-the-harness-module-imports-the-claude-code-sdk: record.ts -> node_modules/@anthropic-ai/claude-agent-sdk/index.js",
    ]);
  });

  it("refuse a Host file that imports a type from Electron", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/client/src/main-process.ts":
        'import { app } from "electron";\nexport const quit = app;\n',
      "packages/host/src/keep-awake.ts":
        'import type { PowerSaveBlocker } from "electron";\nexport type Blocker = PowerSaveBlocker;\n',
    });

    expect(refusals).toStrictEqual([
      "host-imports-nothing-from-electron: packages/host/src/keep-awake.ts -> node_modules/electron/index.js",
    ]);
  });
});

describe("the border around React, and the ban on Effect", () => {
  it("refuse a file of the Client's state module that imports a type from React", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/client/src/conversation/answer.ts":
        'import type { ReactElement } from "react";\nexport type Drawn = ReactElement;\n',
      "packages/client/src/state/session-store.ts":
        'import type { Dispatch } from "react";\nimport { createStore } from "zustand/vanilla";\nexport type Send = Dispatch<string>;\nexport const store = createStore;\n',
    });

    expect(refusals).toStrictEqual([
      "client-state-module-imports-no-react: packages/client/src/state/session-store.ts -> node_modules/react/index.js",
    ]);
  });

  it("refuse Effect anywhere, also when it is not installed", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/contract/src/index.ts":
        'import type { Effect } from "effect";\nexport type Work = Effect.Effect<string>;\n',
      "packages/host/src/index.ts":
        'import { Schema } from "@effect/schema";\nexport const schema = Schema;\n',
    });

    expect(refusals).toStrictEqual([
      "no-effect: packages/contract/src/index.ts -> node_modules/effect/index.js",
      "no-effect: packages/host/src/index.ts -> @effect/schema",
      "the-contract-uses-nothing-except-zod: packages/contract/src/index.ts -> node_modules/effect/index.js",
    ]);
  });
});

describe("the bans on RPC libraries and on other SQLite libraries", () => {
  it("refuse an RPC library, which is any package with rpc in its name", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/client/src/index.ts":
        'import type { ORPCError } from "@orpc/client";\nexport type Failure = ORPCError;\n',
      "packages/contract/src/rpc.ts": "export const kinds = 5;\n",
      "packages/host/src/index.ts":
        'import { initTRPC } from "@trpc/server";\nimport { kinds } from "@dm-bench/contract/src/rpc.ts";\nimport { JSONRPCServer } from "json-rpc-2.0";\nimport { connect } from "socket.io-rpc";\nimport { newWebSocketRpcSession } from "capnweb";\nexport const used = [initTRPC, JSONRPCServer, connect, kinds, newWebSocketRpcSession];\n',
    });

    expect(refusals).toStrictEqual([
      "no-rpc-library: packages/client/src/index.ts -> @orpc/client",
      "no-rpc-library: packages/host/src/index.ts -> capnweb",
      "no-rpc-library: packages/host/src/index.ts -> json-rpc-2.0",
      "no-rpc-library: packages/host/src/index.ts -> node_modules/@trpc/server/index.js",
      "no-rpc-library: packages/host/src/index.ts -> socket.io-rpc",
    ]);
  });

  it("refuse every SQLite library except the one built into Node", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/host/src/store/database.ts":
        'import Database from "better-sqlite3";\nimport { DatabaseSync } from "node:sqlite";\nimport type { Client } from "@libsql/client";\nimport type { Kysely } from "kysely";\nimport type { Driver } from "expo.sqlite";\nimport type { SQLiteFS } from "absurd-sql";\nexport const used = [Database, DatabaseSync];\nexport type Others = Client | Driver | Kysely<object> | SQLiteFS;\n',
    });

    expect(refusals).toStrictEqual([
      "only-the-sqlite-built-into-node: packages/host/src/store/database.ts -> @libsql/client",
      "only-the-sqlite-built-into-node: packages/host/src/store/database.ts -> absurd-sql",
      "only-the-sqlite-built-into-node: packages/host/src/store/database.ts -> expo.sqlite",
      "only-the-sqlite-built-into-node: packages/host/src/store/database.ts -> kysely",
      "only-the-sqlite-built-into-node: packages/host/src/store/database.ts -> node_modules/better-sqlite3/index.js",
    ]);
  });
});

describe("the ban on circular imports", () => {
  it("refuse two files that import each other, also when one import is of a type only", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/contract/src/request.ts":
        'import type { Response } from "./response.ts";\nexport interface Request { readonly answeredBy?: Response }\n',
      "packages/contract/src/response.ts":
        'import { type Request } from "./request.ts";\nexport interface Response { readonly answers: Request }\nexport const kind = "response";\n',
    });

    expect(refusals).toStrictEqual([
      "no-circular-imports: packages/contract/src/request.ts -> packages/contract/src/response.ts",
    ]);
  });
});

describe("the border around the contract", () => {
  it("refuse a contract file that imports anything but Zod, also an import of a type", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/client/src/index.ts": "export interface Sidebar { readonly width: number }\n",
      "packages/contract/src/index.ts":
        'import { z } from "zod";\nimport type { ZodMiniType } from "zod/mini";\nimport { readFile } from "node:fs/promises";\nimport type { RawData } from "ws";\nimport type { Sidebar } from "../../client/src/index.ts";\nimport { kinds } from "./kinds.ts";\nexport const used = [z, readFile, kinds];\nexport type Seen = RawData | Sidebar | ZodMiniType;\n',
      "packages/contract/src/kinds.test.ts":
        'import { expect, it } from "vitest";\nimport fc from "fast-check";\nimport { kinds } from "./kinds.ts";\nit("counts", () => { expect(kinds).toBe(5); fc.assert(fc.property(fc.nat(), () => true)); });\n',
      "packages/contract/src/kinds.ts": "export const kinds = 5;\n",
    });

    expect(refusals).toStrictEqual([
      "the-contract-uses-nothing-except-zod: packages/contract/src/index.ts -> fs/promises",
      "the-contract-uses-nothing-except-zod: packages/contract/src/index.ts -> packages/client/src/index.ts",
      "the-contract-uses-nothing-except-zod: packages/contract/src/index.ts -> ws",
    ]);
  });

  it("refuse a contract file that reaches past Zod through a test of the contract", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/contract/src/index.ts":
        'import type { Reader } from "./reader.test.ts";\nexport type Used = Reader;\n',
      "packages/contract/src/reader.test.ts":
        'import { readFile } from "node:fs/promises";\nexport type Reader = typeof readFile;\n',
    });

    expect(refusals).toStrictEqual([
      "nothing-imports-a-test-file: packages/contract/src/index.ts -> packages/contract/src/reader.test.ts",
    ]);
  });
});

describe("the border around the Host's tests", () => {
  it("refuse a test of the Host that reaches past the contract, the entry point and the stand-ins", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "fixtures.ts": "export interface Fixture { readonly name: string }\n",
      "packages/contract/src/index.ts": "export interface Prompt { readonly text: string }\n",
      "packages/host/src/index.ts": "export interface Harness { readonly name: string }\n",
      "packages/host/src/sessions/session.ts": "export interface Session { readonly id: string }\n",
      "packages/host/src/store/rows.test.ts":
        'import { rows } from "./rows.ts";\nexport const seen = rows;\n',
      "packages/host/src/store/rows.ts": "export const rows = 0;\n",
      "packages/host/test/sessions.test.ts":
        'import type { Harness } from "@dm-bench/host";\nimport type { Prompt } from "@dm-bench/contract";\nimport { standIn } from "./stand-ins/harness.ts";\nimport { session } from "../src/sessions/session.ts";\nimport { runCommand } from "../../../tools/run-command.ts";\nimport type { Fixture } from "../../../fixtures.ts";\nimport { expect } from "vitest";\nexport const used = [standIn, session, runCommand, expect];\nexport type Seen = Harness | Prompt | Fixture;\n',
      "packages/host/test/stand-ins/harness.ts":
        'import type { Harness } from "../../src/index.ts";\nexport const standIn: Harness = { name: "stand-in" };\n',
      "packages/host/test/test-client/view.ts":
        'import type { Session } from "../../src/sessions/session.ts";\nexport type Viewed = Session;\n',
      "tools/run-command.ts": "export const runCommand = (): void => {};\n",
    });

    expect(refusals).toStrictEqual([
      "a-host-test-reaches-only-the-contract-the-entry-point-and-the-stand-ins: packages/host/src/store/rows.test.ts -> packages/host/src/store/rows.ts",
      "a-host-test-reaches-only-the-contract-the-entry-point-and-the-stand-ins: packages/host/test/sessions.test.ts -> fixtures.ts",
      "a-host-test-reaches-only-the-contract-the-entry-point-and-the-stand-ins: packages/host/test/sessions.test.ts -> packages/host/src/sessions/session.ts",
      "a-host-test-reaches-only-the-contract-the-entry-point-and-the-stand-ins: packages/host/test/sessions.test.ts -> tools/run-command.ts",
      "a-host-test-reaches-only-the-contract-the-entry-point-and-the-stand-ins: packages/host/test/test-client/view.ts -> packages/host/src/sessions/session.ts",
    ]);
  });

  it("refuse a test of the Host that reaches the Host's internals through a test of the contract", async () => {
    expect.hasAssertions();

    const refusals = await refusalsIn({
      "packages/contract/test/peek.test.ts":
        'import type { Session } from "../../host/src/sessions/session.ts";\nexport type Peeked = Session;\n',
      "packages/host/src/sessions/session.ts": "export interface Session { readonly id: string }\n",
      "packages/host/test/sessions.test.ts":
        'import type { Peeked } from "../../contract/test/peek.test.ts";\nexport type Seen = Peeked;\n',
    });

    expect(refusals).toStrictEqual([
      "nothing-imports-a-test-file: packages/host/test/sessions.test.ts -> packages/contract/test/peek.test.ts",
    ]);
  });
});
