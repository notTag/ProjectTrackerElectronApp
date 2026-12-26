// Projects, lanes and tickets are shared: one row per real-world thing, so an
// edit by any member is immediately what every other member sees. Users attach
// to that shared data two ways — membership (who can see a project) and
// assignment (who is working a ticket) — never by owning a private copy.
export const SCHEMA_VERSION = 12
// First version with closing lanes; opening an older file seeds and backfills them once.
export const CLOSING_LANES_SCHEMA_VERSION = 5
export const CURRENT_ORCHESTRATOR_PROMPT_SCHEMA_VERSION = 7
export const LANE_VISITS_SCHEMA_VERSION = 8
export const APP_DEFAULT_ORCHESTRATOR_PROMPT_SCHEMA_VERSION = 9
export const USER_RENAMABLE_DEFAULT_WORKFLOW_SCHEMA_VERSION = 10
export const TICKET_NEXT_LANE_RULES_SCHEMA_VERSION = 11
export const AUTO_SAVED_WORKFLOWS_SCHEMA_VERSION = 12

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS schema_meta (
  version INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- archived = 1 once the user deleted its scan directory: the row and its board
-- are kept but never shown, so re-adding the directory restores them.
-- ponytail: on the shared row, so archiving hides it for every member. Move it
-- to project_members if a second user ever needs their own archive.
CREATE TABLE IF NOT EXISTS projects (
  path TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  priority TEXT NOT NULL,
  notes TEXT NOT NULL,
  source TEXT NOT NULL,
  package_manager TEXT,
  github_url TEXT,
  github_json TEXT,
  has_git INTEGER NOT NULL,
  has_package_json INTEGER NOT NULL,
  has_readme INTEGER NOT NULL,
  last_modified_at TEXT,
  last_scanned_at TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0
);

-- Who can see a project. A project with no members is visible to nobody, so
-- scanning adds the scanning user as a member.
CREATE TABLE IF NOT EXISTS project_members (
  project_path TEXT NOT NULL REFERENCES projects(path) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (project_path, user_id)
);

CREATE TABLE IF NOT EXISTS swim_lanes (
  id TEXT NOT NULL,
  project_path TEXT NOT NULL REFERENCES projects(path) ON DELETE CASCADE,
  name TEXT NOT NULL,
  agent_prompt TEXT NOT NULL,
  agent_file_path TEXT NOT NULL,
  output_target TEXT NOT NULL DEFAULT '',
  orchestrator_prompt TEXT NOT NULL DEFAULT '',
  orchestrator_file_path TEXT NOT NULL DEFAULT '',
  -- Dormant since #168: copied into current_agent_orchestrator_prompt once, then
  -- no longer read or written; kept because migrations are additive only.
  orchestrator_prompt_override TEXT NOT NULL DEFAULT '',
  current_agent_orchestrator_prompt TEXT NOT NULL DEFAULT '',
  auto_run_agent_id TEXT,
  auto_run_terminal_id TEXT,
  auto_run_worktrees INTEGER NOT NULL DEFAULT 1,
  full_auto INTEGER NOT NULL DEFAULT 0,
  -- A ticket entering a lane with this set counts as closed for metrics.
  closes_ticket INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL,
  -- The unassigned column owns an agent prompt but must never be deletable, so
  -- it is flagged here rather than living in the ordered lane list.
  is_unassigned INTEGER NOT NULL DEFAULT 0,
  agent_sets_version INTEGER NOT NULL DEFAULT 0,
  -- Dormant since #127: no longer read or written; kept because migrations are additive only.
  waits_for_pull_request_merge INTEGER NOT NULL DEFAULT 0,
  orchestrator_poll_minutes INTEGER NOT NULL DEFAULT 2,
  orchestrator_poll_active INTEGER NOT NULL DEFAULT 1,
  auto_run_model TEXT NOT NULL DEFAULT '',
  orchestrator_agent_id TEXT,
  orchestrator_model TEXT NOT NULL DEFAULT '',
  -- Not a foreign key: it may name the virtual unassigned lane.
  next_lane_id TEXT,
  -- Where the lane's node sits in the graph view, as {x, y}. NULL means the default row slot.
  graph_position_json TEXT,
  stacks_below_previous INTEGER NOT NULL DEFAULT 0,
  auto_run_host TEXT NOT NULL DEFAULT '',
  auto_run_remote_paths_json TEXT,
  orchestrator_host TEXT NOT NULL DEFAULT '',
  next_lane_rules_json TEXT,
  PRIMARY KEY (project_path, id)
);

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  project_path TEXT NOT NULL REFERENCES projects(path) ON DELETE CASCADE,
  -- Deliberately not a foreign key: a ticket may sit in the virtual unassigned
  -- column, which has no swim_lanes row until someone configures its prompt.
  lane_id TEXT NOT NULL,
  -- NULL means nobody has picked it up. ON DELETE SET NULL so removing a user
  -- releases their tickets back to the board instead of deleting the work.
  assignee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  number INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  branch_name TEXT,
  worktree_path TEXT,
  pull_request_url TEXT,
  pull_request_state TEXT,
  pull_request_merged_at TEXT,
  labels_json TEXT,
  checklist_json TEXT,
  agent_run_json TEXT,
  external_id TEXT,
  external_url TEXT,
  full_auto INTEGER NOT NULL DEFAULT 0,
  external_links_json TEXT,
  images_json TEXT,
  move_to_lane_id TEXT,
  move_on_complete INTEGER NOT NULL DEFAULT 0,
  move_rules TEXT,
  move_rules_passed_lane_id TEXT,
  next_lane_rules_json TEXT,
  ready_lane_id TEXT,
  -- Owned by the triggers in CLOSED_AT_TRIGGERS_SQL, never written by the app.
  closed_at TEXT,
  version TEXT,
  agent_id TEXT,
  model TEXT NOT NULL DEFAULT '',
  lane_position INTEGER,
  lane_position_lane_id TEXT,
  machine TEXT NOT NULL DEFAULT '',
  UNIQUE (project_path, number)
);

-- Classification of a project, shared like the project itself.
CREATE TABLE IF NOT EXISTS project_paths (
  kind TEXT NOT NULL,
  path TEXT NOT NULL,
  PRIMARY KEY (kind, path)
);

-- Where a person scans on their own disk: genuinely per-user, never shared.
CREATE TABLE IF NOT EXISTS user_paths (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  path TEXT NOT NULL,
  PRIMARY KEY (user_id, kind, path)
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);

-- A board's named lane sets. lanes_json is each one's stored copy; the active
-- one's live swim_lanes rows are its working copy, written back only by Save to
-- Store or Save and switch.
CREATE TABLE IF NOT EXISTS workflows (
  id TEXT NOT NULL,
  project_path TEXT NOT NULL REFERENCES projects(path) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL,
  lanes_json TEXT NOT NULL,
  store_entry_id TEXT,
  synced_at TEXT,
  synced_fingerprint TEXT,
  PRIMARY KEY (project_path, id)
);

-- Global lane presets (#146), not tied to a board. lane_json holds a
-- swim_lanes row minus project_path, position, graph_position_json,
-- stacks_below_previous and the machine-specific auto_run_host,
-- auto_run_remote_paths_json and orchestrator_host; the prompts travel as content because file paths are
-- project-relative.
CREATE TABLE IF NOT EXISTS lane_store (
  id TEXT PRIMARY KEY,
  lane_id TEXT NOT NULL,
  origin_project_path TEXT NOT NULL,
  name TEXT NOT NULL,
  lane_json TEXT NOT NULL,
  agent_markdown TEXT NOT NULL DEFAULT '',
  orchestrator_markdown TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workflow_store (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  origin_project_path TEXT NOT NULL,
  name TEXT NOT NULL,
  lanes_json TEXT NOT NULL,
  prompts_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workflow_store_versions (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES workflow_store(id) ON DELETE CASCADE,
  lanes_json TEXT NOT NULL,
  prompts_json TEXT NOT NULL DEFAULT '{}',
  published_by_project_path TEXT NOT NULL,
  published_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lane_store_versions (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES lane_store(id) ON DELETE CASCADE,
  lane_json TEXT NOT NULL,
  agent_markdown TEXT NOT NULL DEFAULT '',
  orchestrator_markdown TEXT NOT NULL DEFAULT '',
  published_by_project_path TEXT NOT NULL,
  published_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS workflow_versions_by_entry ON workflow_store_versions (entry_id);

CREATE TABLE IF NOT EXISTS ticket_lane_visits (
  id INTEGER PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  lane_id TEXT NOT NULL,
  entered_at TEXT NOT NULL,
  left_at TEXT,
  backfilled INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS ticket_lane_visits_by_ticket ON ticket_lane_visits (ticket_id, entered_at);

CREATE INDEX IF NOT EXISTS lane_store_versions_by_entry ON lane_store_versions (entry_id, published_at);
CREATE INDEX IF NOT EXISTS tickets_by_board ON tickets (project_path, lane_id);
CREATE INDEX IF NOT EXISTS tickets_by_assignee ON tickets (assignee_id);
CREATE INDEX IF NOT EXISTS tickets_by_external_id ON tickets (external_id);
CREATE INDEX IF NOT EXISTS lanes_by_board ON swim_lanes (project_path, position);
CREATE INDEX IF NOT EXISTS members_by_user ON project_members (user_id);
`

// CREATE TABLE IF NOT EXISTS leaves tables from older databases untouched, so
// columns added after a table first shipped are listed here and added on open.
export const ADDED_COLUMNS = [
  { table: 'swim_lanes', column: 'output_target', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'swim_lanes', column: 'auto_run_agent_id', definition: 'TEXT' },
  { table: 'swim_lanes', column: 'auto_run_terminal_id', definition: 'TEXT' },
  { table: 'swim_lanes', column: 'auto_run_worktrees', definition: 'INTEGER NOT NULL DEFAULT 1' },
  { table: 'swim_lanes', column: 'full_auto', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'tickets', column: 'full_auto', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'tickets', column: 'worktree_path', definition: 'TEXT' },
  { table: 'tickets', column: 'pull_request_url', definition: 'TEXT' },
  { table: 'tickets', column: 'pull_request_state', definition: 'TEXT' },
  { table: 'tickets', column: 'pull_request_merged_at', definition: 'TEXT' },
  { table: 'tickets', column: 'external_links_json', definition: 'TEXT' },
  { table: 'tickets', column: 'move_to_lane_id', definition: 'TEXT' },
  { table: 'tickets', column: 'move_on_complete', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'projects', column: 'archived', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'swim_lanes', column: 'closes_ticket', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'swim_lanes', column: 'orchestrator_prompt', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'swim_lanes', column: 'orchestrator_prompt_override', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'tickets', column: 'closed_at', definition: 'TEXT' },
  { table: 'tickets', column: 'version', definition: 'TEXT' },
  { table: 'swim_lanes', column: 'agent_sets_version', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'swim_lanes', column: 'auto_run_model', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'swim_lanes', column: 'orchestrator_agent_id', definition: 'TEXT' },
  { table: 'swim_lanes', column: 'orchestrator_model', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'tickets', column: 'agent_id', definition: 'TEXT' },
  { table: 'tickets', column: 'model', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'swim_lanes', column: 'next_lane_id', definition: 'TEXT' },
  { table: 'swim_lanes', column: 'orchestrator_poll_minutes', definition: 'INTEGER NOT NULL DEFAULT 2' },
  { table: 'swim_lanes', column: 'orchestrator_poll_active', definition: 'INTEGER NOT NULL DEFAULT 1' },
  { table: 'swim_lanes', column: 'orchestrator_file_path', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'tickets', column: 'images_json', definition: 'TEXT' },
  { table: 'tickets', column: 'move_rules', definition: 'TEXT' },
  { table: 'tickets', column: 'move_rules_passed_lane_id', definition: 'TEXT' },
  { table: 'tickets', column: 'ready_lane_id', definition: 'TEXT' },
  { table: 'lane_store', column: 'origin_project_path', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'swim_lanes', column: 'waits_for_pull_request_merge', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'swim_lanes', column: 'graph_position_json', definition: 'TEXT' },
  { table: 'swim_lanes', column: 'current_agent_orchestrator_prompt', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'swim_lanes', column: 'stacks_below_previous', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'tickets', column: 'lane_position', definition: 'INTEGER' },
  { table: 'tickets', column: 'lane_position_lane_id', definition: 'TEXT' },
  { table: 'swim_lanes', column: 'auto_run_host', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'swim_lanes', column: 'auto_run_remote_paths_json', definition: 'TEXT' },
  { table: 'tickets', column: 'machine', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'swim_lanes', column: 'orchestrator_host', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'swim_lanes', column: 'next_lane_rules_json', definition: 'TEXT' },
  { table: 'tickets', column: 'next_lane_rules_json', definition: 'TEXT' },
  // NULL until the board's first workflow swap or create materializes "Default".
  { table: 'projects', column: 'active_workflow_id', definition: 'TEXT' },
  { table: 'projects', column: 'default_workflow_id', definition: 'TEXT' },
  { table: 'projects', column: 'global_agent_rules_json', definition: 'TEXT' },
  { table: 'projects', column: 'global_orchestrator_rules_json', definition: 'TEXT' },
  { table: 'projects', column: 'lead_orchestrator_prompt', definition: 'TEXT' },
  { table: 'projects', column: 'lead_orchestrator_file_path', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'projects', column: 'lead_orchestrator_poll_minutes', definition: 'INTEGER NOT NULL DEFAULT 2' },
  { table: 'projects', column: 'lead_orchestrator_poll_active', definition: 'INTEGER NOT NULL DEFAULT 1' },
  { table: 'projects', column: 'lead_orchestrator_agent_id', definition: 'TEXT' },
  { table: 'projects', column: 'lead_orchestrator_model', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: 'workflows', column: 'store_entry_id', definition: 'TEXT' },
  { table: 'workflows', column: 'synced_at', definition: 'TEXT' },
  { table: 'workflows', column: 'synced_fingerprint', definition: 'TEXT' },
  { table: 'swim_lanes', column: 'store_entry_id', definition: 'TEXT' },
  { table: 'swim_lanes', column: 'synced_at', definition: 'TEXT' },
  { table: 'swim_lanes', column: 'synced_fingerprint', definition: 'TEXT' }
]

// closed_at lives in triggers, not app code, because agents move tickets by
// writing lane_id with the sqlite3 CLI while the app may be closed. The app's
// ticket UPDATE always lists lane_id, so each trigger checks the value moved.
const isClosingLane = (laneIdExpression: string) =>
  `EXISTS (SELECT 1 FROM swim_lanes WHERE project_path = NEW.project_path AND id = ${laneIdExpression} AND closes_ticket = 1)`
const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')"

export const CLOSED_AT_TRIGGERS_SQL = `
CREATE TRIGGER IF NOT EXISTS tickets_closed_at_on_move
AFTER UPDATE OF lane_id ON tickets
WHEN NEW.lane_id IS NOT OLD.lane_id
BEGIN
  UPDATE tickets SET closed_at = CASE
    WHEN NOT ${isClosingLane('NEW.lane_id')} THEN NULL
    WHEN ${isClosingLane('OLD.lane_id')} THEN COALESCE(closed_at, ${NOW})
    ELSE ${NOW}
  END
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS tickets_closed_at_on_insert
AFTER INSERT ON tickets
WHEN ${isClosingLane('NEW.lane_id')}
BEGIN
  UPDATE tickets SET closed_at = ${NOW} WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS tickets_lane_position_on_move
AFTER UPDATE OF lane_id ON tickets
WHEN NEW.lane_id IS NOT OLD.lane_id AND NEW.lane_position_lane_id IS NOT NEW.lane_id
BEGIN
  UPDATE tickets SET lane_position = NULL, lane_position_lane_id = NULL WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS tickets_lane_visit_on_insert
AFTER INSERT ON tickets
BEGIN
  INSERT INTO ticket_lane_visits (ticket_id, lane_id, entered_at) VALUES (NEW.id, NEW.lane_id, ${NOW});
END;

CREATE TRIGGER IF NOT EXISTS tickets_lane_visit_on_move
AFTER UPDATE OF lane_id ON tickets
WHEN NEW.lane_id IS NOT OLD.lane_id
BEGIN
  UPDATE ticket_lane_visits SET left_at = ${NOW} WHERE ticket_id = NEW.id AND left_at IS NULL;
  INSERT INTO ticket_lane_visits (ticket_id, lane_id, entered_at) VALUES (NEW.id, NEW.lane_id, ${NOW});
END;

-- Flagging a lane later counts what already sits in it, dated like the
-- migration backfill; unflagging it un-closes them.
CREATE TRIGGER IF NOT EXISTS swim_lanes_closed_at_on_flag
AFTER UPDATE OF closes_ticket ON swim_lanes
WHEN NEW.closes_ticket IS NOT OLD.closes_ticket
BEGIN
  UPDATE tickets SET closed_at = CASE WHEN NEW.closes_ticket = 1 THEN COALESCE(updated_at, created_at) END
  WHERE project_path = NEW.project_path AND lane_id = NEW.id;
END;

-- A lane row can first appear already flagged (the unassigned column gets its
-- row on first configure), so the insert path backfills the same way.
CREATE TRIGGER IF NOT EXISTS swim_lanes_closed_at_on_flagged_insert
AFTER INSERT ON swim_lanes
WHEN NEW.closes_ticket = 1
BEGIN
  UPDATE tickets SET closed_at = COALESCE(closed_at, updated_at, created_at)
  WHERE project_path = NEW.project_path AND lane_id = NEW.id;
END;
`

export const PATH_KIND_SCAN = 'scan'
export const PATH_KIND_HIDDEN = 'hidden'
export const PATH_KIND_THIRD_PARTY = 'third_party'

export const SETTING_VERSION = 'version'
export const SETTING_SCANNED_AT = 'snapshot_scanned_at'
export const SETTING_SCAN_FAILURES = 'snapshot_failures'
export const SETTING_UPDATED_AT = 'updated_at'
// Board view preferences live in user_settings as one JSON blob rather than
// columns on swim_lanes: they are per-user and purely presentational, so they
// never need to be queried, joined, or migrated alongside the shared board.
export const SETTING_BOARD_PREFERENCES = 'board_preferences'
export const SETTING_THEME = 'theme'
export const SETTING_DEFAULT_AGENT_ORCHESTRATOR_PROMPT = 'default_agent_orchestrator_prompt'
export const SETTING_MACHINES = 'machines'
export const SETTING_SSH_CONFIG_PATH = 'ssh_config_path'
export const SETTING_REMOTE_REPO_PATHS = 'remote_repo_paths'
