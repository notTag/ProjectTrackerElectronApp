# PRD — #277 Auto Run fails when two tickets enter a lane together (git ref-lock race)

Branch `t277-bug-an-error` · worktree `.worktrees/t277` (`/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t277`)
Labels: bug, agents, git · Design: none needed (no UI change; the existing error toast stays) · PRD → In Development

## What we're building
A fix that makes Auto Run's `git fetch origin` survive concurrent runs. Fetches in the same repo wait for each other, and a fetch that loses a ref-lock race gets retried.

## Who it's for
Board users with Auto Run on, especially with Full auto, where several tickets reach a lane at about the same time while other tickets' agents are pushing branches.

## Problem it solves
Moving #275 and #276 into In Development together failed with:

```
Error invoking remote method 'lane:auto-run': Error: Could not fetch origin — error: cannot lock ref
'refs/remotes/origin/t276-multiple-instances': is at 07aab1de… but expected f7cf74ce…
```

No worktree, no agent tab; the user only saw the toast and had to move the ticket again by hand. Full auto pipelines stop at that point.

Root cause (checked against the code):
- `freshMainRef` (`electron/ticketWorktree.ts:93`) runs `git fetch --quiet --prune origin` on each call. Its comment says "fetched once per Auto Run", but each ticket arriving in a lane starts its own Auto Run, so two arrivals mean two fetches running in one repo at once.
- git updates remote-tracking refs with compare-and-swap. If another writer moves `refs/remotes/origin/<branch>` between the fetch's read and its write, the fetch aborts with `cannot lock ref` / `unable to update local ref`. Those writers are a parallel in-app fetch, or an agent's `git push` / `git fetch` in a ticket worktree (a push updates `refs/remotes/origin/<branch>`). Worktrees share the ref store with the main checkout.
- Nothing is corrupted. The error is transient and a retry succeeds.

## How it should work
All callers go through `freshMainRef`: local `prepareTicketWorktrees`, and SSH via `prepareRemoteRun` → `prepareTicketWorktrees` (`electron/sshHosts.ts:228`). The fix goes only there, wrapped around the fetch call:

1. **Serialize per repo.** Keep a module-level `Map<key, Promise>` chain. Key = `repositoryRoot` plus the runner's machine identity (remote runs on different hosts must not block each other, and the same path on two hosts is two different repos). `MachineRunner` (`electron/ticketWorktree.ts:33`) has no machine identity today, and `sshRunner(machine)` returns a new object on every call, so the runner object itself can't be the key. Add an optional `machineKey?: string` to `MachineRunner`: `sshRunner` sets it from the `SshMachine`'s connection fields (user/host/port), and the local runner leaves it unset (key falls back to `local`). Each fetch chains onto the previous promise for its key and runs after it settles, whether it succeeded or failed. Drop the map entry when the chain's tail settles, so the map doesn't grow without limit.
2. **Retry ref-lock races.** If the fetch's stderr/message matches `cannot lock ref` or `unable to update local ref`, retry up to 2 more times with a short backoff (~250 ms, then ~750 ms). Any other error fails at once.
3. **Fail hard when retries run out.** The thrown error keeps the current form `Could not fetch origin — <git message>`, so the toast stays as it is.
4. Fix the misleading "fetched once per Auto Run" comment to say what actually happens.

Not doing:
- Falling back to a stale `origin/main` when fetch keeps failing (user decision: keep failing hard).
- Cross-process locking against outside git processes. The retry covers them, and git's own ref locks already keep the refs consistent.
- Deduping (sharing one fetch result between concurrent runs). Serializing is enough. Add deduping only if back-to-back fetches turn out to be slow.

## Acceptance criteria
- Two tickets moved into an Auto Run lane at the same moment both get their worktree and agent tab, with no error toast.
- A fetch whose first attempt fails with `cannot lock ref` is retried and Auto Run succeeds.
- A real fetch failure (no network, auth, bad remote) still surfaces as `Could not fetch origin — …`, with no retry for non-lock errors and no more than 3 attempts for lock errors.
- Concurrent `freshMainRef` calls on the same repo key never run `git fetch` at the same time. Calls on different keys don't wait for each other.
- Unit tests in `electron/ticketWorktree.test.ts` (or `ticketWorktree.runner.test.ts`, which already fakes a `MachineRunner`) cover: serialize (second fetch starts only after the first resolves), retry-then-succeed, retry-exhausted error, and non-lock error with no retry.
- `bun run` typecheck/lint/tests pass.

## Repro (manual)
1. Turn on Auto Run for In Development.
2. Drag two tickets into In Development within about a second of each other while another ticket's agent pushes a branch, or run `git fetch` in a loop in a worktree.
3. Before the fix, one run fails with `cannot lock ref 'refs/remotes/origin/…'`. After the fix, both tabs open.

## Open questions
None.
