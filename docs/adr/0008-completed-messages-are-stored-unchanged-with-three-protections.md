# Each completed message is stored unchanged in one row, with three protections for the disk

The Host stores every completed message of a Session exactly as the Harness delivered it, one row per message, and never changes a row afterwards. These rows are the source of truth. What a Client shows is worked out from them when they are read, and streamed fragments are not stored.

Conversations hold images and long tool output. So that the store does not fill the disk, three protections are in the schema from its first version:

1. Each image or other embedded file is stored once, in a side table, and the messages refer to it.
2. Each message is compressed without loss.
3. The store's size is visible in the Bench from Milestone 1.

The Bench keeps a copy of its own because Claude Code's transcript file cannot be the only store (see the first option below), and because later Harnesses, search across all conversations and the phone Client all work from one store.

## What was measured

The figures come from one month of real Claude Code transcripts on one Mac.

- Fewer than 1% of the messages held two thirds of the bytes.
- Embedded files were 72% of the bytes, and 60% of those bytes repeated a file that was already there.
- With the side table alone, the store takes about half the space of the transcripts. With compression as well, it takes about a third. Compression alone, without the side table, gains only a factor of 1.6.
- Every message came back byte for byte after it was written and read again through both protections.
- Claude Code's files hold more than the conversation: about a quarter of their bytes are other records. The Bench stores what arrives in the stream, which is close to the conversation alone. The storage ticket measures the exact size.

## Considered options

- **Claude Code's transcript as the only store, with the Bench as a layer that draws it.** It would add almost nothing to the disk and need no filling up. Three facts rule it out. After a `/compact`, the SDK's reader returns nothing from before the compaction. Claude Code deletes transcripts after a period (30 days by default) that cannot be set to "never", and the Bench cannot exempt a Session. And some content never reaches the reader: the result of each turn (usage, cost, duration, kind of error), the structured tool result (for example the patch of an edit) and the permission decision.
- **A slimmer, reworked form with large content cut (T3 Code).** It is the best for the disk, but what is cut is gone for good. T3 Code later removed image data from its stored tool output in a way that cannot be undone.
- **Reduced display items with tool output cut at 64 KB (Orca).** Content is lost here too. Orca has no clean-up and no view of the size, and its users report stores of 846 MB.
- **An event log with tables derived from it (T3 Code's structure).** It is a second model beside the Harness's own messages. T3 Code trims its log, so the derived tables became its only truth.
- **Everything inside the row, with no side table and no compression.** About three times the disk for the same content.

## Consequences

- Compression and the side table live inside the store module. Everything outside it receives the original message, so the protections do not stand in the way of passing a conversation to another Harness later.
- Turns that were made outside the Bench are filled up from Claude Code's transcript. A message carries the same `uuid` in the stream and in the transcript, so filling up is exact and can be repeated. It must happen before a compaction.
- The stream does not repeat the user's prompts. The Bench stores each prompt it sends, with a `uuid` it sets itself; the transcript then carries the same one.
- A streamed assistant message is not yet final: its stop reason is empty and its usage is from the start of the response. The transcript's version is the final one. The storage ticket decides which version the row of a completed message holds, and records it here.
- The result of each turn, the structured tool result and the permission decision are stored from the stream, because they cannot be filled up later.
- What the Bench itself did or decided (Projects, Sessions, permission requests and their answers) lives in tables of its own.
- A test with a budget guards the size: on recorded runs, the store must stay below the size of Claude Code's own transcript of the same Sessions.
- Nothing is trimmed or deleted automatically. Archiving and deleting come later, as the user's own choice.
- Changing this decision later means converting stored data. Because the original messages are kept, any later form can be computed from them. A store that has cut content does not allow the reverse.

The research behind this is in `docs/research/host-stack.md`, section 2, and `docs/research/transcript-as-source.md`.
