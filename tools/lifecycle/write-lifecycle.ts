import { renderLifecycle } from "./render-lifecycle.ts";
import { writeFile } from "node:fs/promises";

// Writes the Host's lifecycle tables as docs/host-lifecycle.md, the form Daniel reads.
await writeFile(new URL("../../docs/host-lifecycle.md", import.meta.url), renderLifecycle());
