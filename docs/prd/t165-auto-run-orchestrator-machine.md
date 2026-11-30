#--- PRD #165: Auto Run orchestrator machine — this Mac or a remote ---#

Problem
	Auto Run's orchestrator tab (AUTORUN-ORCHESTRATOR-<LANE>) always runs on this Mac, in the project root
	Want: a second Machine select in the modal's Orchestrator section, chosen independently of the ticket Machine select
		local / local, remote / local, local / remote, same remote, two different remotes
	App adds placement FACTS to the orchestrator prompt; what to do with them stays in the lane's Agent Orchestrator prompt (user, 2026-11-30)

Work location
	Branch t165-auto-run-remote, worktree .worktrees/t165
	BLOCKED until #167 merges (ssh hosts, sshTabCommand, sshRun, autoRunRemotePaths, remote D8 prompt): merge main into this branch before writing code
	#167 is In Development, no PR yet (checked 2026-11-30)

Today (verified on origin/main 669fd1d)
	Modal: src/components/board/AutoRunConfirmModal.vue
		Orchestrator <section v-if="!isHeadless"> holds Agent + Model; picks emitted as AutoRunPicks
		Machine row (#151): bare <select> with one Local option, unbound
	Launch builders
		buildOrchestratorLaunch(lane, entries, agent, context, model) → { command, title } (src/shared/orchestrator.ts:344)
		callers: BoardView.vue launchTerminalAutoRun ~l.403, agentRuns.ts Full auto handoffs ~l.163
	Prompt: orchestratorPrompt (orchestrator.ts:334)
		saved prompt (current || default) → fillTokens(ORCHESTRATOR_PROMPT_TOKENS); else renderOrchestratorPrompt
		built-in prompt embeds local-only commands: sqlite3 -readonly "$HOME/…/project-tracker.sqlite" ticket query, {{terminal}} tab list/close recipes (osascript / Warp pgrep + kill)
		lane orchestrator .md context appended via withAdditionalContext
	IPC: 'lane:auto-run' (electron/ipcHandlers.ts:510)
		orchestratorTab(orchestrator) validates { command, title } (electron/terminalLaunch.ts:33)
		orchestrator tab = last tab, opened in the project root by runCommands

Placement facts (what each placement can reach)
	O = orchestrator machine, T = ticket machine
	O local, T local
		ticket DB yes · tab list/close yes · agent messages yes → today, unchanged
	O local, T remote
		ticket DB yes · tab list/close yes (ticket tabs are local terminal tabs running ssh -t) · agent messages no
		ticket agents on <host> cannot write the ticket DB (#167 D8)
	O remote, T local
		ticket DB no · tab list/close no · agent messages no (different machines)
	O remote, T same remote
		ticket DB no · tab list/close no · agent messages yes (same machine)
	O remote A, T remote B
		ticket DB no · tab list/close no · agent messages no

Decisions
	D1 Same machine list in both selects: Local + every entry the ticket select shows (#167 ssh hosts, later #162 VPS)
		one source, so #162 entries show up in both with no extra work
	D2 Lane remembers it: new SwimLane.orchestratorHost?: string, absent / '' = Local
		swim_lanes column orchestrator_host TEXT NOT NULL DEFAULT '' → schema.ts migration list + stateRepository upsert + IPC lane whitelist (same spots #167 touches for auto_run_host)
		written on confirm only when changed (mirrors #167 D9); no lane settings field
		on modal open: stored host not in the fetched list → Local
	D3 Remote repo path reuses #167's per-host map lane.autoRunRemotePaths
		orchestrator cwd on a remote = that host's repo root, never a worktree (it watches every ticket)
		Orchestrator section shows its own Remote path input only when its host is remote AND differs from the ticket host
		same host → one path, the ticket section's input
		Run disabled while a remote host has an empty path
	D4 Facts only, in one block, no instructions
		new token {{machine}} → placement block; added to ORCHESTRATOR_PROMPT_TOKENS + ORCHESTRATOR_TOKEN_MEANINGS (typecheck forces the meaning) → shows in the ⓘ Variables tip
		block content, one line each:
			Orchestrator machine: this Mac | <host>
			Ticket agents machine: this Mac | <host>
			Ticket DB (sqlite at the app's path): reachable | not reachable from <host>
			Ticket agents can message you: yes | no
			Tab list/close in <terminal label>: reachable | not reachable from <host>
			Ticket agents can write the ticket DB: yes | no
		no verbs like "move", "close", "stop": what to do stays in the lane prompt (no "move on PR opened" etc.)
	D5 Local + Local is byte-identical to today
		built-in prompt: block omitted
		saved prompt containing {{machine}}: filled with the Local/Local block (the user asked for it)
		saved prompt without {{machine}}: unchanged
	D6 Any other placement always carries the facts
		built-in prompt: block rendered right after the first line ("You are the Auto Run orchestrator…")
		saved prompt with {{machine}}: filled in place
		saved prompt without {{machine}}: block appended after the prompt, before the lane .md context (same seam as withAdditionalContext)
		reason: a custom prompt written for local runs would otherwise run its sqlite / tab commands against the wrong machine with no warning
	D7 Unreachable capabilities become facts, not wrong commands
		O remote → built-in ticket query line replaced by "Ticket state: not reachable from <host>"
			same hazard as #167 D8: $HOME on a remote macOS with the app installed hits THAT machine's DB
		O remote → {{terminal}} filled with "Tabs open in <terminal label> on the user's Mac: not reachable from <host>"
		gh pr list line kept everywhere: repo-level, works wherever gh is logged in
		all other tokens ({{tickets}}, {{ticket_numbers}}, {{lanes}}, {{lane_name}}, {{lane_id}}, {{poll_step}}, next-lane tokens) filled the same on every placement
		built-in "You report only…" line unchanged: it is today's built-in default, not new behavior
	D8 Same-remote placement: ticket prompt's #167 D8 line states the orchestrator fact
		O and T on the same host → "Running on <host>: the tracker DB isn't reachable. The orchestrator runs on this machine." instead of #167's orchestrator-not-reachable wording
		still a fact, no instruction; everything else in #167 D8 unchanged
	D9 Launch
		O local → today's tab, project root
		O remote → main wraps the orchestrator command: sshTabCommand(host, `cd ${shellQuote(path)} && ${command}`) (#167 builder)
		tab still opens in the chosen local terminal, last, same AUTORUN-ORCHESTRATOR-<LANE> title → reconcile + title matching unchanged
		reachability: O host gets the same `ssh -o BatchMode=yes -o ConnectTimeout=10 <host> true` check as #167, before any tab opens; fail → whole run fails, no ticket left running
		O host == T host → checked once
	D10 Full auto handoffs (agentRuns.ts) keep the orchestrator local, as #167 D6 keeps their tickets local
	D11 Headless runs have no orchestrator section → no orchestrator Machine select

Data model
	SwimLane.orchestratorHost?: string
	swim_lanes.orchestrator_host TEXT NOT NULL DEFAULT ''
	AutoRunPicks gains orchestratorHost: string ('' = Local) + orchestratorRemotePath when D3 shows its own input
	OrchestratorPromptContext gains placement: { orchestratorHost?: string; ticketHost?: string }
		absent = Local; pure input, built in the renderer from the picks

IPC
	'lane:auto-run' payload gains optional orchestratorRemote: { host, path }
		validated exactly like #167's remote: host in listSshHosts() AND isSafeHostAlias → else "Unknown SSH host: <host>"
		path non-empty, absolute (/ or ~/) → else "Invalid remote repo path."
		orchestratorRemote without orchestrator → "Invalid Auto Run orchestrator."
		absent → today's local orchestrator path, untouched
	preload.cts + webBridge.ts + bridgeApi.ts: add the field
	store autoRunLane: pass orchestratorRemote through; no agentRun change (the orchestrator has no ticket record)

Renderer
	AutoRunConfirmModal.vue Orchestrator section: Machine <select> beside Agent + Model, same options as the ticket Machine select
		default = lane.orchestratorHost (D2)
		Remote path input per D3
	BoardView.vue launchTerminalAutoRun: placement into the orchestrator context, orchestratorRemote into the store call, editLane on change
	orchestrator.ts
		placementFacts(placement, context) → string block (pure)
		orchestratorPromptParts adds machine; terminal swapped per D7
		renderOrchestratorPrompt: block + ticket-query swap per D5/D6/D7
		orchestratorPrompt: append rule for saved prompts without {{machine}} (D6)
	buildOrchestratorLaunch signature unchanged except context; ssh wrapping lives in main (D9), so the renderer never builds ssh strings

Tests
	orchestrator.test.ts, one case per placement (5 rows of the facts table)
		built-in prompt: block present / absent (Local+Local), ticket query vs not-reachable line, {{terminal}} content
		Local+Local built-in prompt equals today's output exactly (snapshot of current string)
		saved prompt with {{machine}} filled on every placement; without it → appended on non-local, untouched on Local+Local
		every other token still filled on every placement
		every placement block line is "<fact>: <value>", no imperative verbs like "move" or "stop" (guards D4)
	ticket prompt: same-host D8 wording vs #167 wording
	IPC (beside #167's lane:auto-run remote tests): unknown host, unsafe host (-oProxyCommand=…, a;b), bad path, orchestratorRemote without orchestrator, absent → local
	launch command: remote orchestrator tab = ssh -t <host> '<cd path && command>' with quoting round-trip (path with spaces + single quotes); local unchanged
	stateRepository.test.ts: orchestrator_host migrates on an older DB
	modal: second select lists the same machines, independent choice, path input rules (D3), stored host missing → Local
	bun run test + typecheck green
	manual (isolated DB copy, ssh localhost as the remote): Local/Local, Local/remote, remote/Local, same remote — orchestrator tab opens on the right machine and prints the facts

Acceptance criteria
	Auto Run modal has two Machine selects: ticket agent section (#151) and Orchestrator section
	Both list the same machines; each chosen independently (local/remote, remote/local, same machine)
	Orchestrator tab launches on its selected machine
	App adds only placement facts to the orchestrator prompt (which machine, ticket DB / agent messages / tab control reachable); behavior, ticket moves included, stays in the lane's Agent Orchestrator prompt
	No workflow-specific behavior hardcoded (no built-in "move on PR opened")
	Local + Local: prompt and launch unchanged
	Saved / custom orchestrator prompts still fill their tokens on every placement
	Tests cover each placement's prompt, launch command and IPC payload validation

Out of scope
	Remote ticket tabs (#167), ticket Machine select (#151, merged)
	Remote agents reporting back / remote DB access (#164)
	VPS machine type (#162)
	Full auto handoff orchestrator on a remote (D10)

Docs
	docs/feature-map.md Auto Run section: orchestrator Machine select, placement facts, {{machine}} token
