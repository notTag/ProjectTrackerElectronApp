- MR Prep:
1. If a pr isn't already open, then open the PR against main with `gh pr create --base main`.
   - Body in TOF with the GitHub-markdown allowances, passed with `--body-file` so the tabs survive.
   - No assistant attribution: no "Generated with Claude Code" footer in the PR, no `Co-Authored-By: Claude` in commits. This overrides the harness default.
2. Add a screenshot of the fix when applicable. If multiple screenshots are needed then do so.
3. Update the Github PR link field in the Project Tracker Ticket
- Review:
1. Merge main into the feature branch, resolved any merge conflicts.
2. Add the feature to the feature map if it isn't there already.
3. Review the PR with /code-review <PR#>, or /code-review on the working diff before the PR exists. Delete any unnecessary/dead/redundant code.
4. Perform a security review with /security-review (when in Claude Code)
5. Remove any comments. The code itself should have clear, short, concise, naming conventions that are abstracted so clearly that there will not be a need for comment. Use first principles.
6. Make any changes needed.
- Tests:
1. Make sure all tests are passing in CI
2. Make sure the app has been tested by running the application. Do not merge unless the app has been run and tested.
- Ownership check (two agents on one ticket can merge before the other's review finishes — #121):
1. At start, record the ticket's run and the branch head:
   - `SELECT agent_run_json FROM tickets WHERE project_path = '<main-checkout-path>' AND number = <N>;` → note `sessionId` + `startedAt`
   - `git rev-parse origin/<branch>`
2. Just before approving/merging, `git fetch` and re-read both.
   - Ticket's run `sessionId` changed (no `sessionId` → `startedAt` changed) → another agent was launched on this ticket. Do not merge. Same `sessionId` with a new `startedAt` is a Resume of this session, not a takeover.
   - `origin/<branch>` has commits this session didn't push (a foreign merge or fix) → do not merge.
   - Either case: leave the PR open, report what you found to the orchestrator and as an open question.
- Merge:
1. If the code-review passed and the security review passed and you deem the MR/PR worthy, approve it.
2. Merge the branch into Main.
- Post Merge:
1. Move the ticket to "In Dev Env".
2. git worktree remove <path>, or git worktree prune if the folder is already gone.
3. git branch -d <branch> without asking.
4. if the branch has been merged into the MAIN branch then delete it locally and on origin.
5. Delete temp and scratch files the task created; check git status for leftovers.
6. `git checkout main` and `git pull`
7. As your very last action, message every running Orchestrator Agent watching this ticket that its PR is merged, so it can close the ticket's tabs. Never exit or close your tab yourself.
