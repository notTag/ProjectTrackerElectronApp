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

## 2026-12-13 — ticket #264 (Product Requirements Document lane)
```sql
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.schema tickets
SELECT number, substr(external_links_json,1,300), worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY number DESC LIMIT 2;
SELECT lane_id, branch_name, worktree_path, external_links_json, length(description) FROM tickets WHERE id='57b2945e-537c-46a2-8317-d2bc9eea0446';
SELECT number, lane_id, external_links_json, substr(description, -400) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (255,261);
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/prd-section.md') AS TEXT), updated_at = '<now>' WHERE id = '57b2945e-537c-46a2-8317-d2bc9eea0446' AND lane_id = 'prd';
SELECT lane_id, substr(description,-200) FROM tickets WHERE id='57b2945e-537c-46a2-8317-d2bc9eea0446';
PRAGMA integrity_check;
UPDATE tickets SET lane_id = 'in-development', updated_at = '<now>' WHERE id = '57b2945e-537c-46a2-8317-d2bc9eea0446' AND lane_id = 'prd';
SELECT lane_id FROM tickets WHERE id = '57b2945e-537c-46a2-8317-d2bc9eea0446';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #264 (In Development lane)
```sql
-- isolated app copy for local verification
.backup '<scratchpad>/userdata/project-tracker.sqlite'
DELETE FROM user_paths WHERE kind='scan';  -- on the scratchpad copy only
-- lane move
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=264;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='57b2945e-537c-46a2-8317-d2bc9eea0446' AND lane_id='in-development';
SELECT lane_id FROM tickets WHERE id='57b2945e-537c-46a2-8317-d2bc9eea0446';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #264 (Merge Request Review lane)
```sql
-- ownership check (start + pre-merge)
SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=264;
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=264;
PRAGMA table_info(tickets);
SELECT pull_request_url, pull_request_state FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=264;
-- PR link
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/292', updated_at='<now>' WHERE id='57b2945e-537c-46a2-8317-d2bc9eea0446';
SELECT pull_request_url FROM tickets WHERE id='57b2945e-537c-46a2-8317-d2bc9eea0446';
PRAGMA integrity_check;
-- isolated app copy for local verification
.backup '<scratchpad>/userdata/project-tracker.sqlite'
DELETE FROM user_paths WHERE kind='scan';  -- on the scratchpad copy only
-- post-merge lane move
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='<in-dev-env lane id>', updated_at='<now>' WHERE id='57b2945e-537c-46a2-8317-d2bc9eea0446' AND lane_id='in-pr';
SELECT lane_id FROM tickets WHERE id='57b2945e-537c-46a2-8317-d2bc9eea0446';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #263 (Idea lane, session 2a158064)
```sql
SELECT id, lane_id, title, branch_name, worktree_path, labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=263;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT description FROM tickets WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
SELECT labels_json, count(*) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json LIKE '%bug%' GROUP BY labels_json ORDER BY 2 DESC LIMIT 5;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), labels_json='["bug"]', branch_name='t263-bug-ticket-cloning', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t263', lane_id='prd', updated_at='2026-12-13T19:20:16.000Z' WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
SELECT lane_id, typeof(description), length(description), labels_json, branch_name, worktree_path FROM tickets WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #263 (PRD lane, session f94df7cf)
```sql
SELECT substr(description,-500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=247;
SELECT lane_id, branch_name, worktree_path FROM tickets WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
SELECT description FROM tickets WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
BEGIN; UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), lane_id='in-development', updated_at='2026-12-13T19:21:23.000Z' WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a'; COMMIT;
SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #263 (In Development lane, session 8250a680)
```sql
-- real DB
.backup '<scratchpad>/userdata/project-tracker.sqlite'
-- isolated copy (<scratchpad>/userdata) for app test
.tables
SELECT kind, path FROM user_paths;
.schema lane_visits
.schema ticket_lane_visits
DELETE FROM user_paths WHERE kind='scan'; INSERT INTO user_paths(kind,path) VALUES('scan','<scratchpad>/projects');  -- insert failed: user_id NOT NULL
.schema user_paths
SELECT id FROM users;
SELECT count(*) FROM user_paths WHERE kind='scan';
INSERT INTO user_paths(user_id,kind,path) VALUES('local','scan','<scratchpad>/projects');
SELECT kind,path FROM user_paths WHERE kind='scan';
SELECT project_path FROM projects WHERE project_path LIKE '%clonetest%';  -- no such column
.schema projects
SELECT path,status FROM projects WHERE path LIKE '%clonetest%';
SELECT id,name FROM swim_lanes WHERE project_path LIKE '%clonetest%' ORDER BY position;
.schema tickets
SELECT lane_id, count(*) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' GROUP BY lane_id LIMIT 4;
SELECT t.id,t.number,t.lane_id,(SELECT count(*) FROM ticket_lane_visits v WHERE v.ticket_id=t.id) FROM tickets t WHERE project_path LIKE '%clonetest%';
SELECT t.number,t.title,t.lane_id,(SELECT count(*) FROM ticket_lane_visits v WHERE v.ticket_id=t.id) FROM tickets t WHERE project_path LIKE '%clonetest%';
SELECT t.number,t.created_at,v.lane_id,v.entered_at,v.backfilled FROM tickets t JOIN ticket_lane_visits v ON v.ticket_id=t.id WHERE project_path LIKE '%clonetest%' ORDER BY t.number;
-- real DB: move to Merge Request
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=263;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', updated_at='2026-12-13T19:30:30.000Z' WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
SELECT lane_id, updated_at FROM tickets WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #262 (Merge Request Review lane, session 56e82558)
```sql
SELECT agent_run_json, lane_id, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=262; -- failed: no pr_url column
SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=262;
PRAGMA table_info(tickets);
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=262;
-- test-app runs (scratch copies only): sqlite3 <live> ".backup <scratch copy>"; PRAGMA integrity_check; SELECT count(*) FROM tickets; scan-path rewrite of user_paths in the copy
-- post-merge lane move:
.backup '<scratchpad>/db-backup.sqlite'
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id='<in-dev-env lane id>', updated_at='<now>' WHERE id='4b1ee598-e524-4680-919c-de2f97a5e6aa';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #248 (Merge Request Review lane, session 37796f3a)
```sql
SELECT agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=248;  -- no such column pr_url
SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=248;
PRAGMA table_info(tickets);
SELECT pull_request_url, lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=248;
-- copy for the app run: isolated DB
.backup '<scratchpad>/app/userdata/project-tracker.sqlite'
DELETE FROM user_paths WHERE kind='scan'; INSERT INTO user_paths(user_id,kind,path) VALUES('local','scan','<scratchpad>/app/projects');
-- ownership check before merge
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=248;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
-- post merge: move to In Dev Env
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
SELECT lane_id, updated_at FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #266 (Idea lane, session b1ccd038)
```sql
PRAGMA table_info(tickets);
SELECT * FROM tickets WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number,lane_id,branch_name,worktree_path,labels_json,substr(checklist_json,1,300),substr(description,1,1200) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (262,248);
SELECT count(*) FILTER (WHERE move_rules<>''), count(*) FILTER (WHERE move_to_lane_id<>''), count(*) FILTER (WHERE next_lane_rules_json<>'') FROM tickets;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t266-desc.md') AS TEXT), labels_json='["ui","feature"]', branch_name='t266-ticket-modal-updates', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t266', updated_at='<now>' WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
SELECT lane_id,branch_name,worktree_path,labels_json,typeof(description),length(description) FROM tickets WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #266 (Product Requirements Document lane, session 0a364af4)
```sql
SELECT id,name,position FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
PRAGMA table_info(tickets);
SELECT lane_id, length(description), attachments_json FROM tickets WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';  -- no such column attachments_json
SELECT number, substr(images_json,1,300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%PRD%' ORDER BY updated_at DESC LIMIT 2;
SELECT images_json, worktree_path, branch_name FROM tickets WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
.backup '<scratchpad>/db-backup.sqlite'
SELECT lane_id, images_json, agent_run_json IS NOT NULL FROM tickets WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
UPDATE tickets SET images_json=json_insert(images_json,'$[#]','<attachments>/f79f3c7c-18ae-403f-a028-5749b2071ea5/013a012f-a046-43f7-9aea-562cc2a715c0/PRD-t266-ticket-modal-updates.md'), updated_at='<now>' WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
SELECT json_array_length(images_json), typeof(images_json) FROM tickets WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
PRAGMA integrity_check;
UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
SELECT lane_id, json_array_length(images_json), branch_name, worktree_path FROM tickets WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #266 (In Development lane, session ff5cd300)
Isolated test-app copy (`<scratch>/userdata/project-tracker.sqlite`):
```sql
SELECT (SELECT count(*) FROM tickets WHERE coalesce(move_to_lane_id,'')<>''), (SELECT count(*) FROM tickets WHERE next_lane_rules_json LIKE '[{"rule":"",%'), (SELECT version FROM schema_meta);
SELECT number, lane_id, next_lane_rules_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND next_lane_rules_json LIKE '[{"rule":"",%' AND id NOT IN (SELECT id FROM tickets WHERE agent_run_json LIKE '%"running"%') LIMIT 3;
SELECT number FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND checklist_json LIKE '[{%' LIMIT 1;
SELECT next_lane_rules_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=242;
```
Real DB:
```sql
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=266;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
SELECT lane_id FROM tickets WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #266 (Merge Request Review lane, session 50027129)
```sql
SELECT agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=266; -- failed: no pr_url column
PRAGMA table_info(tickets);
SELECT agent_run_json, pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=266;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/296', updated_at='<now>' WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';
PRAGMA integrity_check;
```
Isolated test-app copy (`<scratch>/userdata/project-tracker.sqlite`):
```sql
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT max(number), (SELECT id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=1) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
INSERT INTO tickets (id, project_path, lane_id, number, title, description, created_at, updated_at, labels_json, checklist_json, agent_id, model, next_lane_rules_json, move_on_complete, version) VALUES ('t266-review-test', '/Users/nicktag/Code/Projects/ProjectTracker/electron-app', 'idea', 9266, 'T266 review test ticket', 'Reply ok and stop. Do not run tools.', '<now>', '<now>', '[]', '[]', 'codex', 'gpt-5', '[{"rule":"","laneId":"prd"}]', 1, NULL);
SELECT number, lane_id, agent_id FROM tickets WHERE id='t266-review-test';
SELECT next_lane_rules_json FROM tickets WHERE id='t266-review-test';
```
