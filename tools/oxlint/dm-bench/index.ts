import { definePlugin } from "@oxlint/plugins";
import { hostBackgroundWorkInOnePlace } from "./host-background-work-in-one-place.ts";
import { hostNoThrow } from "./host-no-throw.ts";

/* The plugin for the rules of our own: each holds a rule of ours that no rule of Oxlint or of
   another plugin checks. The Host's two rules hold two of its rules in CODING_STANDARDS.md ("In
   the Host"), and `.oxlintrc.json` switches them on for `packages/host/src/` only. Oxlint loads a
   plugin from the default export of its file (request 25 in docs/rule-decisions.md). */
const dmBenchPlugin = definePlugin({
  meta: { name: "dm-bench" },
  rules: {
    "host-background-work-in-one-place": hostBackgroundWorkInOnePlace,
    "host-no-throw": hostNoThrow,
  },
});

export default dmBenchPlugin;
