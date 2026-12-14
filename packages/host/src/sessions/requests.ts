import type { Item } from "@dm-bench/contract";

/* The permission requests of a Session's current turn that wait for an answer. Each belongs to
   the turn that asked for it; when that turn ends or is stopped, every one still open is
   withdrawn, so that an answer to a request of an old turn finds nothing open. */

const none = 0;

type PermissionRequest = Extract<Item, { readonly type: "permissionRequest" }>;

// An open request: the Harness's id for it, and its item as Clients see it.
interface OpenRequest {
  readonly askId: string;
  readonly item: PermissionRequest;
}

class Requests {
  readonly #open = new Map<string, OpenRequest>();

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

  // The open request with this id of the Harness's, if there is one.
  public findAsked(askId: string): OpenRequest | undefined {
    return [...this.#open.values()].find((open) => open.askId === askId);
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
