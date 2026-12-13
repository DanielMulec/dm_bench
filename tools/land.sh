#!/bin/sh
# Brings the newest commit onto `main` the one way GitHub accepts it (docs/agents/building-a-ticket.md,
# "How a commit reaches `main`"): push it to a branch, wait until GitHub's checks of that same
# commit are green, push it to `main`, delete the branch. It stops at the first step that fails,
# and nobody types a commit id. Run it as `pnpm land`.
#
# LAND_GH names the program that asks GitHub, so that its test can put a stand-in in its place.

set -eu

gh="${LAND_GH:-gh}"
commit="$(git rev-parse HEAD)"
branch="$(git branch --show-current)"

if [ -z "$branch" ] || [ "$branch" = "main" ]; then
  branch="land/$(git rev-parse --short HEAD)"
fi

echo "Pushing $commit to the branch $branch."
git push --quiet origin "HEAD:refs/heads/$branch"

echo "Waiting for GitHub's checks of $commit."
run=""
tries=0
while [ -z "$run" ]; do
  run="$("$gh" run list --commit "$commit" --json databaseId --jq '.[0].databaseId')"
  if [ -z "$run" ]; then
    tries=$((tries + 1))
    if [ "$tries" -gt 30 ]; then
      echo "GitHub started no check of $commit within a minute. Nothing was pushed to main." >&2
      exit 1
    fi
    sleep 2
  fi
done

if ! "$gh" run watch "$run" --exit-status > /dev/null; then
  echo "A check of $commit failed: gh run view $run --log-failed. Nothing was pushed to main." >&2
  exit 1
fi

git push --quiet origin "$commit:refs/heads/main"
git push --quiet origin --delete "$branch"
echo "main is at $commit. The branch $branch is deleted on GitHub."
