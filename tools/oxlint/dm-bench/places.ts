import type { Lint } from "./syntax.ts";
import path from "node:path";
import { z } from "zod";

/* The places of the Host that the rule dm-bench/host-background-work-in-one-place names in its
   option, each a path below the folder Oxlint runs in: a folder ends with "/", a file does not.

   - The owner is the one place that starts work that takes time and owns its failures.
   - The edges that await may use `async` and `await`, and nothing else of that work: the rule
     `typescript/promise-function-async` makes a function that returns a promise `async`, and
     `eslint/require-await` makes an `async` function await, so whoever hands a promise to its
     caller, or waits for one, is such a function. */

type Place = "edge" | "elsewhere" | "owner";

const placesSchema = z.object({
  edges: z.array(z.string()).readonly(),
  owner: z.array(z.string()).readonly(),
});

type Places = z.infer<typeof placesSchema>;

// The shape of the option, which Oxlint checks before a rule runs.
const placesOption = {
  additionalProperties: false,
  properties: {
    edges: { items: { type: "string" }, type: "array" },
    owner: { items: { type: "string" }, type: "array" },
  },
  required: ["edges", "owner"],
  type: "object",
} as const;

const isIn = (file: string, place: string): boolean =>
  place.endsWith("/") ? file.startsWith(place) : file === place;

const placesOf = (context: Lint): Places => {
  const [option] = context.options;

  return placesSchema.parse(option);
};

// Where the file being linted stands among the places of the option.
const placeOf = (context: Lint, { edges, owner }: Places): Place => {
  const file = path.relative(context.cwd, context.filename).split(path.sep).join("/");

  if (owner.some((place) => isIn(file, place))) {
    return "owner";
  }

  return edges.some((place) => isIn(file, place)) ? "edge" : "elsewhere";
};

export { placeOf, placesOf, placesOption };

export type { Place };
