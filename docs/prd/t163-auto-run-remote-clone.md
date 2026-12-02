#--- PRD #163: Auto Run remote machine — clone the repo when missing ---#

Problem
	#167 Auto Run on an SSH host fails unless the repo is already at the typed Remote path
	Want: path missing on the host → Auto Run clones local origin there, then runs #167's flow
	Split from #151; depends on #167 (sshRunner, Remote path field, remote flow in 'lane:auto-run')
	Written against main 95822ee + #167's refreshed PRD (.worktrees/t167, uncommitted, D11-D15)

Builds on #167 (verify landed, don't rebuild)
	D11 MachineRunner fs members async; sshRunner pathExists = test -e, exit 1 = false, exit 255 throws
	D14 "~/" stripped before quoting (ssh starts in $HOME); absolute root from rev-parse used afterwards
		covers the ticket's quoted-~ note → nothing extra here
	sshRunner prefixes GIT_TERMINAL_PROMPT=0 on every git call
		covers the ticket's env note → clone inherits it
	sshRunner execFile has no -t → remote has no tty
	remote flow order: reachability → repo check → worktrees → tabs; all before any tab opens
	store catch path resets running tickets on any thrown error

Decisions (from ticket)
	D1 Clone only when the remote path does not exist; exists but not a repo → #167's error, nothing written
	D2 Destination = #167 Remote path field; prefill ~/projects/<repo-name> when no remembered path; no per-host setting
	D3 Clone URL = local origin as-is; no origin → error before touching the remote
	D4 Auth = whatever the remote has; app stores + copies no credentials

Decisions (added in PRD)
	D5 <repo-name> = basename of the project path (same name the board shows)
	D6 Clone URL resolved lazily: only after the path is found missing
		path exists → origin never read; a repo without origin still runs on an existing remote clone
	D7 Clone URL validation (main process, pure fn validateCloneUrl)
		empty → "Auto Run needs an origin remote to clone onto <host>."
		starts with "-" → "Refusing to clone: origin URL starts with \"-\"."
		control characters → rejected, same message shape
		parses as URL (new URL) with username or password AND scheme http/https → rejected
			"Refusing to clone: origin URL contains credentials. Use a credential helper instead."
			message never includes the URL
		ssh://git@host/… and scp-style git@host:owner/repo allowed (user only, no secret)
	D8 No prompts, no new flags
		GIT_TERMINAL_PROMPT=0 (from sshRunner) → https creds fail fast
		no tty on the remote → ssh can't ask about an unknown host key → "Host key verification failed"
		no GIT_SSH_COMMAND override: it would replace the remote's core.sshCommand (custom keys)
		[~80% confidence — manual check below confirms unknown host key fails, not hangs]
		timeout is the backstop either way
	D9 Clone timeout 10 min (CLONE_TIMEOUT_MS), others keep 60 s
		MachineRunner.run(args, options?: { timeoutMs?: number })
		localRunner + sshRunner honor it; existing callers unchanged
	D10 Clone command: git clone --quiet -- <url> <path>
		"--" ends options; url + path each shellQuoted by sshRunner like every other arg
		git creates missing parent dirs (~/projects) [~85% confidence — manual check confirms; else mkdir -p parent first]
		failed clone: git removes the directory it created → nothing left behind
	D11 Origin read locally: git -C <local repo root> remote get-url origin via localRunner
		failure (no origin) → D7's empty message

Main process
	electron/ticketWorktree.ts
		CLONE_TIMEOUT_MS = 10 * 60 * 1000
		validateCloneUrl(url): string	returns trimmed url or throws (D7)
		ensureRemoteRepository(remotePath, runner, readCloneUrl: () => Promise<string>): Promise<'cloned' | 'existing'>
			await runner.pathExists(remotePath) → true: return 'existing' (repo check stays #167's)
			cloneUrl = validateCloneUrl(await readCloneUrl())
			runner.run(['clone', '--quiet', '--', cloneUrl, remotePath], { timeoutMs: CLONE_TIMEOUT_MS })
			error → "Could not clone origin into <host>:<path> — <git stderr>"
	'lane:auto-run' remote flow (ipcHandlers.ts, #167's block)
		reachability → ensureRemoteRepository → repo check → worktrees → tabs
		readCloneUrl = () => remote get-url origin on the local project root (D11)
		clone then continues normally: freshMainRef fetch works since origin = the cloned URL
	ponytail: two Auto Runs racing the same host + path → second clone fails with git's "already exists"; add a lock if that ever happens

Renderer
	Auto Run modal (#167's remote block)
		Remote path prefill: autoRunRemotePaths[host] ?? `~/projects/${basename(project.path)}`
		hint line under the path: "If this path doesn't exist on <host>, Auto Run clones origin there first."
	nothing else; error surfaces through the store's existing notice/error path

Acceptance criteria
	Remote path missing → origin cloned there, then #167's flow (worktrees on and off)
	Remote path is a git repo → no clone, no origin read, behavior identical to #167
	Remote path exists, not a repo → #167's error, nothing written
	Modal prefills ~/projects/<repo-name> for a host with no remembered path; hint says it clones if missing
	Clone never waits on a prompt (credentials, unknown host key): fails with git's stderr
	Clone timeout 10 min; other git calls still 60 s
	Failed clone → run fails, no tab opened, no ticket left running
	No local origin → clear error, no remote command after the existence check
	URL starting with "-" or http(s) URL with user/password rejected before any remote write; URL not shown in the error
	Local runs unchanged

Tests
	electron/ticketWorktree.runner.test.ts (fake runner records argv + options)
		missing path → clone argv ['clone','--quiet','--',url,path] with timeoutMs = CLONE_TIMEOUT_MS
		existing path → no clone, readCloneUrl never called
		pathExists throws (ssh exit 255) → error propagates, no clone
		clone fails → error carries stderr, mentions host:path
		readCloneUrl rejects → no clone call
	validateCloneUrl cases
		ok: git@github.com:o/r.git, ssh://git@github.com/o/r.git, https://github.com/o/r.git
		rejected: "", "-uhttps://x", "https://user:tok@github.com/o/r", "https://tok@github.com/o/r", url with \n
		error text never contains the token
	ipc: non-repo existing path still fails with #167's message (existing test, assert no clone call)
	modal: prefill when no remembered path; remembered path wins
	bun run test + typecheck green
	manual (isolated DB copy, ssh localhost or a real host)
		path missing → clones, tab opens in .worktrees/tN
		run again → no clone, worktree reused
		path = plain dir → fails, dir untouched
		host whose known_hosts lacks the git host → fails fast with "Host key verification failed", no hang
		confirms D8 + D10 confidence flags

Out of scope
	host selection + launch (#167), report-back #164, remote orchestrator #165, VPS #162
	creating / storing / copying keys or tokens
	installing git or agent CLIs on the remote
	updating the clone's checked-out branch, deleting clones
	clone progress in the UI (long clone = the modal's existing busy state)

Docs
	feature-map.md Auto Run remote section: one line — missing path is cloned from origin
