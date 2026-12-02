#--- PRD #162: Auto Run machine location — your own VPS / box ---#

Written 2026-11-29 against main 00c1f45 + #167's PRD (t167 worktree, not merged)

Problem
	#167 offers only ~/.ssh/config aliases, only from the Auto Run modal
	Want: add a box in the app or point at an ssh config file, and pick where agents run per swimlane and per ticket
	The app never creates, starts, stops or destroys boxes

Blocked by
	#167 must merge first; merge main into this branch before any code
	Everything named sshHosts.ts, sshRunner, sshTabCommand, autoRunHost, autoRunRemotePaths comes from #167
		re-check names against the merged code
	Lifts #167 D1 (aliases only), D6 (Auto Run modal only) and D10 (no remote headless)

Today (verified on this branch, before #167)
	Settings panel: src/components/UiSettingsPanel.vue, mounted from BoardView only
	Ticket launch paths
		Auto Run ▶		BoardView confirmAutoRunLane → store autoRunLane → 'lane:auto-run'
		Full auto handoff	store projects.ts (~l.835-900) → same autoRunLane
		Ticket modal ▶ Run	headless, 'ticket:run-agent'
		Ticket modal ⌁ Run in	store.openIn → electron/openIn.ts openProjectIn
		Ticket modal ⏯ Resume	store resumeTicketAgent → openIn
		Headless Auto Run	store autoRunLaneHeadless
	Per-user settings: user_settings key/value table
	Patch allowlists: TICKET_PATCH_FIELDS, LANE_PATCH_FIELDS in electron/ipcHandlers.ts

Decisions (from ticket)
	D1 Settings > Machine: saved machines (name, host, user, port, key file path) and an ssh config file path
	D2 one Machine dropdown: Local, each saved machine, each ssh config host
	D3 precedence: ticket, then swimlane, then Local
	D4 key file path only; key contents never read, copied or logged
	D5 orchestrator stays local here (#165)
	D6 Settings > Machine has Test connection

Decisions (PRD)
	D7 Machine ref, one string everywhere
		''		lane: Local; ticket: inherit from lane
		'local'		ticket only: force Local over a remote lane
		'saved:<id>'	saved machine
		anything else	ssh config alias
		aliases cannot contain ':' → no collision; #167's stored lane and run values stay valid, no value migration

	D8 One active ssh config file
		setting empty → ~/.ssh/config, no -F (today's #167 behavior)
		setting set → its aliases replace the default list, every call uses -F <path>
		saved machines never get -F

	D9 Required: name, host. Optional: user, port, key path
		omitted values fall to ssh's own defaults
		key given → -i <path> -o IdentitiesOnly=yes

	D10 Renderer sends refs only
		main resolves ref → ssh args; host, user, port, key path never come in a launch payload

	D11 Missing machine (removed, or alias gone from the config)
		every select keeps the stored value, labelled "<value> (missing)"; saved ones "Removed machine (missing)"
		Run buttons disabled, Auto Run modal Run disabled until another machine is picked
		main rejects: "Unknown machine: <ref>"
		Full auto handoff: error shown, no tab, ticket not marked running
		replaces #167's "missing host → Local"

	D12 Remote repo path is per project + machine ref, per user
		replaces #167's lane.autoRunRemotePaths
		input shown wherever a remote machine is picked: Auto Run modal, lane settings, ticket modal
		none remembered at launch → "Set the remote repo path for <machine>."

	D13 One Auto Run may span machines (ticket overrides)
		modal lists overrides: "#12 runs on <machine>"
		modal Machine select = the lane's machine; it does not change ticket overrides
		one path input per distinct remote machine in the run
		main preflights every machine (reach, repo, worktrees) before opening any tab; any failure fails the whole run
		any remote ticket → orchestrator polling forced on (#167 D15)
		local tickets in the run keep the full local prompt
		remote tickets get #167 D8's prompt

	D14 Headless works on remote machines (user decision 2026-11-29)
		ticket modal ▶ Run and Auto Run Headless, saved machines and config aliases
		command
			ssh <sshArgs> -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=15 -o ServerAliveCountMax=3 <destination> <remote command>
			remote command: #167 D13 login + interactive shell wrapper, cd <dir> && agent argv
			no -t, stdin closed
			every argv word shellQuoted, prompt included (local runs use no shell, so quoting is the only guard here)
		same as local: 30 min timeout, output cap, RUN STATUS line, session id, run record, move on success
		prompt: #167 D8 remote prompt
		directory
			worktrees prepared on the machine before any run starts
			main accepts only the remote repo root or a path under <root>/.worktrees/
		preflight per machine (reach, repo, worktrees); any failure starts no run in the Auto Run
		failures
			ssh exit 255 → failed, "Lost connection to <machine>. The agent may still be running there."
			no automatic retry on exit 255: resuming could put two agents on one session and worktree
			exit 127 → "<agent> CLI was not found on <machine>."
			transient agent errors with the connection up → retried as local

	D15 Ticket modal ⌁ Run in, remote
		terminal targets only; disabled for editors
		runs in the remote repo root, no worktree creation (parity with local ⌁ Run in)
		Worktree: prompt line kept only when ticket.agentRun.host equals this ref
		shown command (<pre>) stays the agent command; main adds the ssh wrapper

	D16 Unknown host key is not auto-accepted
		BatchMode fails → ssh's error shown; user connects once in a terminal

Data model
	user_settings (per user, no new table)
		machines		JSON [{ id, name, host, user?, port?, keyPath? }]
		ssh_config_path		string, absent = default
		remote_repo_paths	JSON { projectPath: { ref: path } }
	tickets
		new column machine TEXT NOT NULL DEFAULT ''
		Ticket.machine, TICKET_PATCH_FIELDS; Clone ticket copies it
	swim_lanes
		auto_run_host (from #167) now holds a ref
	TicketAgentRun.host holds a ref
	Migration
		add tickets.machine (schema.ts table + migration list)
		copy each lane's auto_run_remote_paths_json into remote_repo_paths, once
			same project + host on two lanes → later lane position wins
		old column left in place, no longer read or written

Main process
	electron/sshHosts.ts (extend #167)
		validators
			name		1-64 chars, no control chars, unique ignoring case
			host		^[A-Za-z0-9._:-]+$
			user		^[A-Za-z0-9._-]+$
			port		integer 1-65535
			paths		absolute or ~/, no control chars
			all		leading '-' rejected
		resolveMachine(ref) → { label, sshArgs[], destination }
			saved		[-p] [-i … -o IdentitiesOnly=yes] [user@]host
			alias		[-F <path>] alias, alias must be listed and safe
			~ in -F and -i expanded with homedir() before quoting
		sshRunner and sshTabCommand take the resolved machine instead of a host string
		every sshArgs element shellQuoted in the tab command
		key file never opened by the app
	IPC
		'machines:list'		saved machines, config path, aliases
		'machines:save'		add / edit, validated
		'machines:remove'
		'machines:set-config'	validated path, '' clears
		'machines:test'		ssh -o BatchMode=yes -o ConnectTimeout=10 … true, hard timeout; returns ok or stderr
		replaces #167 'ssh:hosts'
	'lane:auto-run'
		each ticket gains machine?: ref; payload gains remotePaths: { ref: path }
		absent / '' → today's local path, untouched
	'ticket:run-agent'
		host?: ref + remotePath?; absent → today's local path, untouched
		main resolves the ref, validates remotePath and cwd
		electron/agentRun.ts: same retry loop, process spawn swapped for ssh when a machine is given
	'lane:prepare-worktrees'
		host?: ref + remotePath?; uses #167's sshRunner
	'project:open-in'
		host?: ref + remotePath? (Resume uses the run's cwd)
		non-terminal target with a host → rejected

Renderer
	One resolver in projectTypes.ts: effectiveMachine(ticket, lane) — used by every launch path and label
	One <MachineSelect> component for the three selects
	Settings panel
		new sidebar group App Settings → Machine (global, not per board)
		list with add / edit / remove, ssh config path text input (no file picker)
		Test connection per saved machine and for a picked config alias
		panel's Reset must not touch machine data
	Lane settings modal
		Machine select (Local + machines) + remote path input
	Ticket modal
		Machine select: "Lane default: <x>", Local, machines + remote path input
		in "Who runs it"
	Field visibility: Machine joins both modals' hideable lists; hiding never changes where it runs
	Auto Run modal: D13, saves lane machine + paths on confirm when changed
	Full auto handoff: resolve per ticket, send remotePaths; success notice names the machine
	Resume: uses agentRun.host, not the current selection
	Bridges: bridgeApi.ts, preload.cts, webBridge.ts, projectTrackerApi.ts

Known limits
	remote agents cannot move tickets → a Full auto chain stops after a remote lane (#164)
	editing a saved machine or switching config files changes where its ref points, including Resume
	repo, agent CLI, login and git credentials must already be on the box
	headless: a dropped connection or timeout ends the local ssh only; the remote agent may keep running
	no stop button for headless runs, local or remote

Acceptance criteria
	Settings > Machine: add, edit, remove a machine; survives restart
	Config path set: its aliases selectable, runs use ssh -F <path>
	Every Machine select lists Local, each saved machine, each config host as separate items
	Test connection shows success or ssh's error, never hangs past the timeout, never prompts
	Saved machine runs through #167's flow: worktrees, tabs, Resume, unreachable-host error
	Ticket overrides lane, lane overrides Local, in Auto Run, ticket modal ▶ Run and ⌁ Run in, and Full auto handoffs
	Headless runs on a remote machine record output and status on the ticket as local runs do
	Lost connection: run marked failed with the message, not retried
	Removed / missing machine: visibly marked, nothing runs anywhere
	Remote repo path remembered per project + machine
	Paths carried over from #167 lanes
	Only the key path stored
	Invalid host / user / port / path or leading '-' rejected in main
	All-local launches: same commands, prompt and ticket writes as before

Tests
	electron/sshHosts.test.ts: each validator, '-' prefix, saved-machine args, -F, paths with spaces and quotes through both shell layers
	electron/ipcHandlers.test.ts: unknown / removed ref, mixed-machine run with one unreachable opens no tab, editor target with host
	electron/storage/stateRepository.test.ts: settings round trip, tickets.machine added to an older DB, path migration
	src/shared: effectiveMachine precedence ('' vs 'local'), remote prompt per ticket in a mixed run
	src/stores/projects.test.ts: handoff to a remote lane, handoff with missing machine, remote headless run record
	electron/agentRun.test.ts: remote argv, prompt with quotes and $( ) arrives literally, 255 not retried, 127 message
	electron/ipcHandlers.test.ts: remote run-agent rejects a cwd outside the remote root
	bun run test + typecheck green
	manual: isolated DB copy, one saved machine + one config-file alias (ssh localhost is enough)

Out of scope
	provider APIs and box lifecycle
	parsing ~/.ssh/config and the Auto Run modal host list (#167)
	orchestrator Machine dropdown / location (#165)
	cloning on the remote (#163), remote report-back (#164)
	passwords, passphrases, key generation, host key acceptance
	remote editors
	stopping or reattaching to a headless run

Docs
	feature-map.md: Settings > Machine, the three selects, precedence, missing-machine behavior

Open questions
	none
