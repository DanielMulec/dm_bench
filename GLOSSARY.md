# DM Bench

DM Bench is one graphical interface for working with several coding agent CLIs. This glossary fixes the words used for its core concepts.

## Language

**Project**:
A folder on disk that the Bench knows about. It may or may not be a git repository.
_Avoid_: Workspace, repo

**Session**:
One conversation inside a **Project**.
_Avoid_: Chat, chat session, thread

**Harness**:
A coding agent CLI that runs a **Session**, such as Claude Code or Codex.
_Avoid_: Coding agent, CLI, backend, provider

**Harness session**:
What a **Harness** itself keeps as one conversation, under an id of its own. A **Session** refers to it.

**Model**:
The LLM a **Harness** uses in a **Session**.

**Host**:
The Bench's long-running process on the machine where the **Harnesses** run. It owns every **Project** and **Session**.
_Avoid_: Server, backend, desktop app

**Client**:
A Bench interface attached to a **Host**, such as the desktop window or the phone.
_Avoid_: App, frontend, remote
