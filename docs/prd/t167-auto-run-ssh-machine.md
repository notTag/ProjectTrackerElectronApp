#--- PRD #167: Auto Run machine location — SSH host ---#

Refreshed 2026-11-28 against main 95822ee (after #151 PR #193, #181 headless)

Problem
	Auto Run ▶ always runs every ticket on this Mac
	Want: pick a remote host from ~/.ssh/config, agents run there over ssh, tabs still open in the local terminal
	Siblings: #162 VPS, #163 clone on remote, #164 remote report-back, #165 remote orchestrator

Today (verified)
	Modal: src/components/board/AutoRunConfirmModal.vue
		Machine <select> with one 'local' option, bound to nothing
		Shell <select> = TERMINAL_TARGETS + Headless (HEADLESS_AUTO_RUN_ID)
		emits AutoRunPicks
	Launch: src/views/BoardView.vue confirmAutoRunLane l.389, launchTerminalAutoRun l.428
	Store: src/stores/projects.ts
		autoRunLane l.1212: writes agentRun before launch, resets it on failure, writes worktree placement after
		resumeTicketAgent l.1549: agentResumeCommand → openIn, local only
	Main: electron/ipcHandlers.ts
		'lane:auto-run' l.720, 'project:open-in' l.707, LANE_PATCH_FIELDS l.300
	Worktrees: electron/ticketWorktree.ts
		MachineRunner { run (async git), pathExists, readText, appendText (all sync) }, localRunner default
		prepareTicketWorktrees hardcodes localRunner
		ensureTicketWorktree checks refs/heads only
	Prompt: src/shared/projectTypes.ts
		ticketAgentPrompt l.808, ticketMetadataLines l.668, agentShellCommand l.994, agentResumeCommand l.1013
		ticketAsAutoRun l.1154 already blanks worktreePath when worktrees are on
	Lane persistence: schema.ts l.81 + migration list l.214, stateRepository.ts l.220 / l.964-999
	No lane.autoRunHost, no ssh code anywhere

Decisions (from ticket)
	D1 hosts = ~/.ssh/config Host aliases only; no passwords/keys stored; auth = whatever ssh does
	D2 host validated in main against parsed aliases + strict pattern; everything sent remote goes through shellQuote
	D3 repo must already exist at the remote path (clone → #163)
	D4 remote agents code + push only; no ticket moves / orchestrator messages (→ #164)
	D5 orchestrator tab stays local (→ #165)
	D6 Auto Run modal only; ticket-modal runs + Full auto handoffs stay local

Decisions (PRD)
	D7 Resume of a run with agentRun.host goes over ssh
		'project:open-in' gains optional host
		main validates it and wraps the command with the same builder → ssh string built in one place
		invalid / removed host → error, nothing opened

	D8 Remote prompt omits everything app-generated that only works on this Mac
		sessionIdentityInstruction		"message the orchestrator" can't cross machines
		moveRulesInstruction			sqlite3 confirm against the tracker DB
		versionInstruction			sqlite3 update (whole section dropped, not just the command)
		FULL_AUTO_INSTRUCTION			says move the ticket + message the orchestrator
		Worktree: metadata line			local path
		Images: metadata lines			local file paths
		Added line, always
			"Running on <host>: the tracker database and the orchestrator are not reachable. Ignore any instruction to update or move the ticket or to send messages. Commit and push your branch, then stop."
		Full auto adds
			"Work without stopping to ask for confirmation. Exit only when nothing waits on you; otherwise leave open questions as the last thing on screen."
		User-written lane prompt / lane file / description are not rewritten; the added line covers them
		Lane move rules and {{next_lane}} text stay user text
		Why: $HOME expands on the remote → sqlite3 errors, or on a Mac with the app installed silently writes the wrong board

	D9 Machine + remote path saved on the lane on confirm, only when changed; no Machine field in lane settings

	D10 Headless not offered when a remote host is picked
		Headless already selected → Shell switches to the lane's terminal
		main has no remote path for 'ticket:run-agent'

	D11 MachineRunner fs members become T | Promise<T>, awaited at call sites
		localRunner and existing test fakes unchanged
		ssh runner: test -e, cat, printf %s … >> …
		test -e exit 1 = false; ssh failure (exit 255) must throw, never read as "missing"

	D12 ensureTicketWorktree: no local branch but refs/remotes/origin/<branch> exists → start from origin/<branch>
		git worktree add --track -b <branch> <path> origin/<branch>
		applies to local and remote; relies on the fetch in freshMainRef

	D13 Remote commands run through the user's shell so PATH is set
		ssh <host> <cmd> starts neither a login nor an interactive shell → claude/codex in ~/.local/bin or Homebrew not found
		tab command: ssh -t <host> <quoted: exec "${SHELL:-/bin/sh}" -lic <quoted: cd <dir> && <agent cmd>>>
		git runner calls stay plain (no rc noise in stdout)
		POSIX-compatible remote shell assumed

	D14 Remote path: absolute or ~/…
		quoted ~ never expands → strip leading "~/" (ssh starts in $HOME)
		then use the absolute root from git rev-parse --show-toplevel for every later command, agentRun.cwd and worktreePath

	D15 Remote launch forces orchestrator polling on for that run
		lane with polling off waits for agent messages that never arrive

Data model
	SwimLane
		autoRunHost?: string
			absent / '' = Local
		autoRunRemotePaths?: Record<string, string>
			host alias → remote repo path, as typed
	swim_lanes columns
		auto_run_host TEXT NOT NULL DEFAULT ''
		auto_run_remote_paths_json TEXT
		schema.ts table + migration list, stateRepository.ts read + upsert, LANE_PATCH_FIELDS
	TicketAgentRun
		host?: string
			absent = local
	Ticket.worktreePath holds the remote path for remote worktree runs

Main process
	New electron/sshHosts.ts
		parseSshConfigHosts(text, readInclude) → string[]
			Host lines, case-insensitive keyword, multiple aliases per line, optional "=" and quotes
			skip aliases containing * ? !
			Include: relative to ~/.ssh, ~ expanded, globs, depth cap 8
			dedupe, keep file order
		listSshHosts()		missing file → []
		isSafeHostAlias(alias)	/^[A-Za-z0-9._@-]+$/, no leading "-"
		assertKnownHost(host)	safe AND listed, else "Unknown SSH host: <host>"
		sshTabCommand(host, dir, command)	shape in D13
		sshRunner(host): MachineRunner
			execFile ssh -o BatchMode=yes -o ConnectTimeout=10 <host> <command>
			git args each shellQuoted, GIT_TERMINAL_PROMPT=0 prefixed
			60 s timeout (GIT_TIMEOUT_MS)
	New IPC 'ssh:hosts' → listSshHosts()
	'lane:auto-run' payload gains optional remote: { host, path }
		absent → today's code path, untouched
		host: assertKnownHost
		path: absolute or ~/, no control characters, else "Invalid remote repo path."
		order, all before any tab opens
			reachability: ssh … <host> true → "Cannot reach <host> over SSH: <stderr>"
			repo check: repositoryRootOf(path, sshRunner) → "<host>:<path> is not a git repository."
			worktrees on: prepareTicketWorktrees(root, tickets, runner)
		ticket tabs: sshTabCommand(host, worktree or root, ticket.command)
		orchestrator tab unchanged (D5)
		returns { worktreePaths, remoteRoot }
			worktreePaths [] when worktrees off, as today
	ponytail: one ssh connection per git call; add ControlMaster if launches feel slow

Renderer
	Modal
		hosts fetched on open; options = Local + aliases
		lane.autoRunHost not in list → Local
		host picked
			Remote repo path <input>, prefilled from autoRunRemotePaths[host]
			Run disabled while path empty
			Headless option hidden (D10)
			hint: "Runs on <host> in <path>/.worktrees/tN …"
		AutoRunPicks gains host, remotePath
	BoardView
		editLane when host / path changed
		buildAutoRunLaunch gets remote host in TicketPromptContext (drives D8)
		D15 on the lane passed to buildOrchestratorLaunch
	Store autoRunLane
		optional remote arg; agentRun.host = host
		cwd = typed path before launch; replaced after with worktree path or remoteRoot (both worktree modes)
		failure path unchanged → no ticket left running
	Store resumeTicketAgent: pass run.host to openIn (D7)
	bridgeApi.ts, preload.cts, webBridge.ts, projectTrackerApi.ts: remote, ssh:hosts, open-in host
	TicketCard worktree chip title: <host>:<path> when agentRun.host set

Unchanged (verify, don't rebuild)
	tab titles + session ids
	reconcileAgentRuns: local tab check by title
	Warp pgrep recipe: local ssh argv carries --session-id <uuid>

Known limits
	local branch that already exists is used as-is, even if behind origin (local run → remote run → local run)
	unpushed local commits are not on the remote
	remote needs: agent CLI installed + logged in, git fetch/push credentials, the repo
	later run on another host or Local overwrites Ticket.worktreePath

Acceptance criteria
	Machine select lists Local (default) + every literal Host alias, Include followed, wildcards + Host * skipped
	Lane remembers machine + per-host remote path; missing / removed host → Local
	Local launch: same commands, prompt, payload and ticket writes as today
	Remote launch opens each ticket tab in the chosen local terminal running ssh -t <host> …
	Agent binary found on a host where it is only on the login/interactive PATH
	Worktrees on: .worktrees/tN on the remote from fresh origin main (or origin/<branch>); ticket records remote path; agentRun.host = host
	Worktrees off: agent starts in the remote repo root
	Resume of a remote run goes over ssh
	Unreachable host or non-git path → whole run fails, clear error, no ticket left running, no tab opened
	Unknown / unsafe host rejected in main even if the renderer sends it
	Remote prompt contains no sqlite3 command and no orchestrator-message instruction from the app
	Headless not selectable with a remote host

Tests
	electron/sshHosts.test.ts
		aliases per line, case, comments, wildcards, negations, Include relative + absolute + loop, missing file
		isSafeHostAlias rejects -oProxyCommand=…, a;b, $(x), spaces, backticks
		sshTabCommand: path + command with spaces and single quotes survive both shell layers (run through sh, compare)
		runner: exit 1 from test -e = false, exit 255 throws
	electron/ticketWorktree.runner.test.ts: async fs members; origin/<branch> start point
	electron/ipcHandlers.test.ts: unknown host, unsafe host, bad path, open-in host
	src/shared/agentSession.test.ts or prompt test: remote prompt omits D8 items, local prompt unchanged
	src/stores/projects.test.ts: remote launch writes host + cwd; failed launch leaves nothing running; resume passes host
	electron/storage/stateRepository.test.ts: new columns migrate an older DB (pattern l.356)
	bun run test + typecheck green
	manual: isolated DB copy, one real host (or ssh localhost), 1 ticket, worktrees on, then Resume

Out of scope
	VPS #162, clone #163, remote report-back #164, remote orchestrator #165
	password / key management
	Machine in lane settings, ticket modal, Full auto handoffs
	headless remote runs

Docs
	feature-map.md (repo root) Auto Run: Machine select + remote behavior
