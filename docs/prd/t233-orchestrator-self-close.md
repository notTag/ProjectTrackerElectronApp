# PRD — Ticket #233: Orchestrator agents closing on load

## What
Bug fix. A lane's Auto Run orchestrator (seen on the Idea lane) decides it is a duplicate of itself and ends its own session right after launch, so the launched tickets run unwatched.

## Who
The board owner running Auto Run on any lane in full auto: they rely on one live orchestrator per lane per board to follow tickets, answer open questions and close finished handoff tabs.

## Problem
The launched orchestrator prompt is the lane's saved prompt plus the lane's `AgentOrchestratorPrompt.md`, appended by `orchestratorPrompt()` → `withAdditionalContext()` (`src/shared/orchestrator.ts:501`, `src/shared/agents.ts:590`).

Verified causes:
1. `SwimlaneAgentPrompt/Idea/AgentOrchestratorPrompt.md` lines 1-2 say "If there is already an {{lane_name}} orchestrator agent … send your list of tickets to it and close yourself." No self-exclusion: the `{{terminal}}` section lists every tab, including the orchestrator's own `AUTORUN-ORCHESTRATOR-IDEA · electron-app#…` tab → it counts itself → closes. The same file's line 28 says the opposite ("stop and stay open: it closes your tab").
   - Other lane files checked (PRD, In-Development, Merge-Request, In-Dev-Env, Design, Design-Match-Review, Value-Determination): no unguarded self-close line. Only Idea is affected in the repo files.
2. The saved orchestrator prompt in the DB for lanes `idea`, `prd`, `in-development` (this board) has the guarded ListAgents check, but its duplicate path ends with `sleep 3 && kill $PPID` → violates #188 (no agent ends its own session).
3. That saved check matches "AUTORUN-ORCHESTRATOR- plus the lane name in caps" — a prefix. Session names carry a project suffix (`orchestratorTabTitle(lane, projectPath)` = `AUTORUN-ORCHESTRATOR-IDEA · electron-app#43875c`), so an Idea orchestrator on another board also counts as a duplicate.
4. No source code (`src/`) contains `kill $PPID`, `ListAgents` or "close yourself" — the bad rules live only in the lane file and in user-saved DB text.

## How it should work
- An orchestrator decides "another orchestrator for this lane on this board exists" only from ListAgents (its own session is never listed), never from the terminal tab list.
- The match is the exact session name for this lane + board, not a prefix.
- On a duplicate: SendMessage its session id, tab title and tickets to the existing orchestrator, then stop and stay open. The existing orchestrator closes the duplicate's tab (#188). Never `kill $PPID`, never exit.
- No duplicate → it is the main orchestrator and prints its first pass.

## Requirements / implementation
1. `SwimlaneAgentPrompt/Idea/AgentOrchestratorPrompt.md`: delete lines 1-2. Rewrite line 28's rule to the shape below and move it to the top of the file:
   `- On start, run ListAgents. Your own session is never listed; ignore the terminal tab list for this check. If a session named exactly {{orchestrator_name}} is listed, SendMessage it your session id, your tab title and all your tickets, then stop and stay open: it closes your tab. Never exit, kill your own process or close yourself. Otherwise you are the main {{lane_name}} orchestrator.`
2. New prompt token `{{orchestrator_name}}` in `ORCHESTRATOR_PROMPT_TOKENS` (`src/shared/orchestrator.ts:291`), filled with `orchestratorTabTitle(lane, context.projectPath)` — the same string passed as `sessionName` in `buildOrchestratorLaunch`. Add it to the token help. Works in both the saved prompt and the lane file (both are filled from the same parts).
3. Test in `src/shared/orchestrator.test.ts`: for every `SwimlaneAgentPrompt/*/AgentOrchestratorPrompt.md`, the launched prompt (`orchestratorPrompt` with the file as additional context) contains no "close yourself" and no `kill $PPID`; `{{orchestrator_name}}` fills to the full title including the project suffix.
4. Saved DB prompts are user-authored: the agent does not edit them. The PR body names the rule to change in lanes `idea`, `prd`, `in-development`: replace "named AUTORUN-ORCHESTRATOR- plus the {{lane_name}} lane name in caps" with "named exactly {{orchestrator_name}}" and replace "then end your session with sleep 3 && kill $PPID" with "then stop and stay open: it closes your tab". No app-side normalization (YAGNI).

## Out of scope
- Two orchestrators launched at the same instant both seeing each other → #235 (duplicate launch is an app-side guard, not a prompt fix).

## Acceptance
- No Idea orchestrator open → Auto Run → orchestrator tab stays open and prints its first pass.
- Idea orchestrator already open on this board → second one hands its tickets over via SendMessage and stays open; first one closes its tab.
- Idea orchestrator open on a different board → not treated as a duplicate.
- Launched prompt for every lane file: no unguarded "close yourself", no `kill $PPID` (test).
- `bun run test` and typecheck pass.

## Design
Not needed: prompt text + one token, no UI.

## Branch / worktree
Branch: t233-bug-orchestrator-agents
Worktree: /Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t233

## Open questions
None
