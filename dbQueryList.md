# DB query log

DB: `~/Library/Application Support/Project Tracker/project-tracker.sqlite`

## 2026-12-13 — ticket #247 (PRD lane)
```sql
PRAGMA table_info(tickets);
SELECT id, lane_id, title, length(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=247;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT substr(description, -600), worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=242;
SELECT branch_name, worktree_path, external_links_json FROM tickets WHERE id='a9f3fd59-9826-4cd8-8068-cf3d35d65ed8';
.backup '<scratchpad>/db-backup.sqlite'
SELECT description FROM tickets WHERE id='a9f3fd59-9826-4cd8-8068-cf3d35d65ed8';
UPDATE tickets SET description = CAST(readfile('<scratchpad>/desc.md') AS TEXT), updated_at = '2026-12-13T07:21:40.000Z' WHERE id='a9f3fd59-9826-4cd8-8068-cf3d35d65ed8';
UPDATE tickets SET lane_id='in-development', updated_at='2026-12-13T07:21:40.000Z' WHERE id='a9f3fd59-9826-4cd8-8068-cf3d35d65ed8';
SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='a9f3fd59-9826-4cd8-8068-cf3d35d65ed8';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #247 (In Development lane)
```sql
.backup '<scratchpad>/db-backup.sqlite'
SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 247;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id = 'in-pr', updated_at = '2026-12-13T08:15:11.000Z' WHERE id = 'a9f3fd59-9826-4cd8-8068-cf3d35d65ed8';
SELECT lane_id FROM tickets WHERE id = 'a9f3fd59-9826-4cd8-8068-cf3d35d65ed8';
PRAGMA integrity_check;
SELECT name FROM pragma_table_info('tickets') WHERE name LIKE '%pull%';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET pull_request_url = 'https://github.com/notTag/ProjectTrackerElectronApp/pull/287', updated_at = '2026-12-13T08:16:02.000Z' WHERE id = 'a9f3fd59-9826-4cd8-8068-cf3d35d65ed8';
SELECT lane_id, pull_request_url FROM tickets WHERE id = 'a9f3fd59-9826-4cd8-8068-cf3d35d65ed8';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #247 (Merge Request Review lane)
```sql
-- ownership check (start + pre-merge)
SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=247;
PRAGMA table_info(tickets);
SELECT pull_request_url FROM tickets WHERE id='a9f3fd59-9826-4cd8-8068-cf3d35d65ed8';
-- isolated app run, on a scratch copy only
.backup '<scratchpad>/userdata/project-tracker.sqlite'
SELECT kind, path FROM user_paths;
DELETE FROM user_paths WHERE kind='scan';
PRAGMA table_info(user_paths);
SELECT DISTINCT user_id FROM user_paths;
SELECT id FROM users LIMIT 3;
INSERT INTO user_paths (user_id, kind, path) VALUES ('local','scan','<scratchpad>/projects');
-- post-merge lane move
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id = 'in-dev', updated_at = '<now>' WHERE id = 'a9f3fd59-9826-4cd8-8068-cf3d35d65ed8';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #262 (Idea lane, session f4f4dcbb)
```sql
SELECT * FROM tickets WHERE id='4b1ee598-e524-4680-919c-de2f97a5e6aa';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number,title,lane_id,substr(replace(description,char(10),' '),1,200) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND (title LIKE '%test%' OR title LIKE '%space%' OR title LIKE '%sandbox%' OR title LIKE '%isolat%') ORDER BY number;
SELECT number,title,lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number BETWEEN 255 AND 270 ORDER BY number;
SELECT labels_json, branch_name, worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json<>'' ORDER BY number DESC LIMIT 3;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), branch_name='t262-project-testing-should', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t262', labels_json='["testing","dx","agents"]', updated_at='2026-12-13T19:20:31.000Z' WHERE id='4b1ee598-e524-4680-919c-de2f97a5e6aa';
PRAGMA integrity_check;
SELECT lane_id, typeof(description), length(description), branch_name, worktree_path, labels_json FROM tickets WHERE id='4b1ee598-e524-4680-919c-de2f97a5e6aa';
```

## 2026-12-13 — ticket #262 idea, Q1 answered (session f4f4dcbb)
```sql
SELECT lane_id, json_extract(agent_run_json,'$.sessionId') FROM tickets WHERE id='4b1ee598-e524-4680-919c-de2f97a5e6aa';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), updated_at='2026-12-13T20:06:04.000Z' WHERE id='4b1ee598-e524-4680-919c-de2f97a5e6aa'; -- Q1: dedicated space = Mission Control Space the run started on
UPDATE tickets SET lane_id='prd', updated_at='2026-12-13T20:06:04.000Z' WHERE id='4b1ee598-e524-4680-919c-de2f97a5e6aa';
PRAGMA integrity_check;
SELECT lane_id, typeof(description), length(description) FROM tickets WHERE id='4b1ee598-e524-4680-919c-de2f97a5e6aa';
```

## 2026-12-13 — ticket #262 (PRD lane, session 4e68509f)
```sql
SELECT id, lane_id, title, length(description), branch FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=262; -- failed: no column branch
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.schema tickets
SELECT lane_id, branch_name, worktree_path, external_links_json, agent_run_json, full_auto FROM tickets WHERE id='4b1ee598-e524-4680-919c-de2f97a5e6aa';
SELECT substr(description,-700) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=247;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), updated_at='2026-12-13T20:07:36.000Z' WHERE id='4b1ee598-e524-4680-919c-de2f97a5e6aa';
UPDATE tickets SET lane_id='in-development', updated_at='2026-12-13T20:07:36.000Z' WHERE id='4b1ee598-e524-4680-919c-de2f97a5e6aa';
PRAGMA integrity_check;
SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='4b1ee598-e524-4680-919c-de2f97a5e6aa';
```

## 2026-12-13 — ticket #262 (In Development lane, session 1d48255d)
```sql
SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 262;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id = 'in-pr', pull_request_url = 'https://github.com/notTag/ProjectTrackerElectronApp/pull/295', updated_at = '2026-12-13T20:24:14.000Z' WHERE id = '4b1ee598-e524-4680-919c-de2f97a5e6aa';
PRAGMA integrity_check;
SELECT lane_id, pull_request_url FROM tickets WHERE id = '4b1ee598-e524-4680-919c-de2f97a5e6aa';
-- test-app/scale-test runs (scratch copies only, never the live DB): sqlite3 <live> ".backup <scratch copy>"; PRAGMA integrity_check; SELECT count(*) FROM tickets; scan-path rewrite of user_paths in the copy
```
