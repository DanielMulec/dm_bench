# The Host stores its data in SQLite through Node's built-in driver

The Host keeps everything it stores (Projects, Sessions and messages) in one SQLite database file, through `node:sqlite`, the driver that is built into Node. We write the SQL by hand, in numbered migrations, and use no ORM (a library that writes the SQL for us). The built-in driver adds no dependency and no compiled add-on to the Bench, and T3 Code and Orca both run on it.

## Considered options

- **better-sqlite3 13.** It is a stable release, where `node:sqlite` is still marked as a release candidate, and it would let us fix our own SQLite version. It is one more compiled dependency of 27 MB. Since version 13 it loads in Electron without a rebuild, so it stays the fallback.
- **libSQL.** Its strength is keeping a database in step with a remote copy, which a Host for one user on one machine does not need. Its compiled package has had only prereleases since March 2026.
- **An ORM or a query builder.** Drizzle's stable release has no `node:sqlite` driver, and Kysely has one only from its community. The schema is small, and messages are stored as they arrive.

## Consequences

- SQLite as the store is the lasting part. The driver sits behind one store module, and both drivers read the same file format, so a change of driver stays inside that module.
- The SQLite version follows the runtime and not our lockfile: 3.54.1 inside Electron 45, and 3.53.4 on Node 26.11.1 (both observed). This is one reason why the Host is developed and tested on the Node version that Electron carries.
- Migrations exist from the first ticket, so that a new field is a small step later.
- Rows come back from the driver without `any` in their type. The store module checks each row against a schema before it hands it on.
- The driver's calls are synchronous: a write holds up the Host's one thread while it runs. Its speed with many Sessions at once and with very long conversations is not measured. T3 Code can run its reads and writes on separate threads, and Orca tracks the stalls that synchronous calls cause in its main process.
- Word search (FTS5) and a size report per table (`dbstat`) were present in every runtime tested. The later search and the view of the store's size can build on them.

The research behind this is in `docs/research/host-stack.md`, section 1.
