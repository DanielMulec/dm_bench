import type { Item } from "@dm-bench/contract";

/* The permission requests of a Session's current turn that wait for an answer, and the ids the
   Host denied in this turn because the Harness asked twice under one. Each request belongs to the
   turn that asked for it; when that turn ends or is stopped, every one still open is withdrawn,
   so that an answer to a request of an old turn finds nothing open. */

const none = 0;

type PermissionRequest = Extract<Item, { readonly type: "permissionRequest" }>;

// An open request: the Harness's id for it, and its item as Clients see it.
interface OpenRequest {
  readonly askId: string;
  readonly item: PermissionRequest;
}

class Requests {
  readonly #open = new Map<string, OpenRequest>();

  readonly #deniedAsAskedTwice = new Set<string>();

  public get anyOpen(): boolean {
    return this.#open.size > none;
  }

  public close(requestId: string): void {
    this.#open.delete(requestId);
  }

  public closeAll(): readonly OpenRequest[] {
    const all = [...this.#open.values()];

    this.#open.clear();

    return all;
  }

  /* Whether the Host denied this id of the Harness's in this turn because it asked twice under
     it: the Harness got one deny for its asks and cannot tell which it answered. */
  public deniedAsAskedTwice(askId: string): boolean {
    return this.#deniedAsAskedTwice.has(askId);
  }

  public denyAsAskedTwice(askId: string): void {
    this.#deniedAsAskedTwice.add(askId);
  }

  // The turn has ended: a new turn may ask under any id again.
  public endTurn(): void {
    this.#deniedAsAskedTwice.clear();
  }

  // The open request with this id of the Harness's, if there is one.
  public findAsked(askId: string): OpenRequest | undefined {
    return this.#open.values().find((open) => open.askId === askId);
  }

  // The open request with this id of the Host's, if there is one.
  public get(requestId: string): OpenRequest | undefined {
    return this.#open.get(requestId);
  }

  public open(request: OpenRequest): void {
    this.#open.set(request.item.requestId, request);
  }
}

export { Requests };

export type { OpenRequest, PermissionRequest };
