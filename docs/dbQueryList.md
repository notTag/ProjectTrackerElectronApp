# DB Query Log

DB: ~/Library/Application Support/Project999/project999.sqlite

## 2026-12-13 — ticket #248 (session a5728a59)
```sql
SELECT id, lane_id, title, length(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=248;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
PRAGMA table_info(tickets);
SELECT description FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
SELECT branch_name, worktree_path, labels_json, checklist_json, full_auto, move_to_lane_id, move_on_complete, agent_id, model FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
SELECT labels_json, count(*) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json IS NOT NULL AND labels_json NOT IN ('','[]') GROUP BY labels_json ORDER BY 2 DESC LIMIT 8;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET labels_json='["feature","agents"]', updated_at='2026-12-13T07:21:07.000Z' WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
PRAGMA integrity_check;
```
# DB query log

## 2026-12-13T07:21:15.000Z — ticket #259 (Idea agent, session f4f92cd5)
```sql
SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=259;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = CAST(readfile('<scratchpad>/desc.md') AS TEXT), updated_at = '2026-12-13T07:21:15.000Z' WHERE id = '65480d5d-0841-43e1-9f02-478cd6f2e8bb';
UPDATE tickets SET lane_id = 'prd', updated_at = '2026-12-13T07:21:15.000Z' WHERE id = '65480d5d-0841-43e1-9f02-478cd6f2e8bb';
PRAGMA integrity_check;
SELECT lane_id, typeof(description), branch_name, worktree_path FROM tickets WHERE id='65480d5d-0841-43e1-9f02-478cd6f2e8bb';
```

## 2026-12-13 — Ticket #251 PRD lane (session 6539f600)
DB: `~/Library/Application Support/Project999/project999.sqlite`, P = `/Users/nicktag/Code/Projects/ProjectTracker/electron-app`
- `.schema tickets`
- `SELECT id, lane_id, branch_name, worktree_path, substr(description,1,300), external_links_json FROM tickets WHERE project_path='P' AND number IN (251,242);`
- `SELECT id,name FROM swim_lanes WHERE project_path='P' ORDER BY position;`
- `SELECT number, external_links_json, images_json FROM tickets WHERE project_path='P' AND number IN (240,242,239);`
- `SELECT number, substr(description, instr(description,'docs/prd')-80, 200) FROM tickets WHERE project_path='P' AND description LIKE '%docs/prd/%' ORDER BY number DESC LIMIT 3;`
- `SELECT length(description) FROM tickets WHERE id='aaa3405f-dd97-4e67-b5af-248bda6a7e8a';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `BEGIN; UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/t251-append.txt') AS TEXT), lane_id = 'in-development', updated_at = '2026-12-13T07:21:25.000Z' WHERE id = 'aaa3405f-dd97-4e67-b5af-248bda6a7e8a' AND lane_id = 'prd'; COMMIT;`  (prd → in-development, appended Open questions: None + PRD file line)
- `SELECT lane_id, branch_name, worktree_path, typeof(description), substr(description, -160) FROM tickets WHERE id='aaa3405f-dd97-4e67-b5af-248bda6a7e8a';`
- `PRAGMA integrity_check;` → ok
## 2026-12-13 — Ticket #255 PRD lane (session 1345545b)
- SELECT id, lane_id, title, branch_name FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=255;
- SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
- PRAGMA table_info(tickets);
- SELECT number, substr(external_links_json,1,300) FROM tickets WHERE project_path='…/electron-app' AND external_links_json LIKE '%PRD%' ORDER BY number DESC LIMIT 3;
- SELECT number, substr(description,-400) FROM tickets WHERE project_path='…/electron-app' AND description LIKE '%PRD%' ORDER BY number DESC LIMIT 2;
- .backup '<scratchpad>/db-backup.sqlite'
- SELECT length(description), worktree_path, lane_id FROM tickets WHERE id='2adb4101-a8a4-49d4-ad27-5a6ea5552965';
- SELECT description FROM tickets WHERE id='2adb4101-a8a4-49d4-ad27-5a6ea5552965';
- UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/prd-append.md') AS TEXT), updated_at='<now>' WHERE id='2adb4101-a8a4-49d4-ad27-5a6ea5552965';
- SELECT length(description), typeof(description) FROM tickets WHERE id='2adb4101-a8a4-49d4-ad27-5a6ea5552965';
- UPDATE tickets SET lane_id='in-development', updated_at='2026-12-13T07:21:39.000Z' WHERE id='2adb4101-a8a4-49d4-ad27-5a6ea5552965';
- SELECT lane_id FROM tickets WHERE id='2adb4101-a8a4-49d4-ad27-5a6ea5552965'; PRAGMA integrity_check;

## 2026-12-13 — Ticket #244 Idea lane (session 07f4f784)
```sql
.schema tickets
SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=244;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = CAST(readfile('<scratchpad>/t244-desc.md') AS TEXT), labels_json = '["bug","ui"]', checklist_json = NULL, updated_at = '2026-12-13T07:21:14.000Z' WHERE id = 'a6efa8c8-acdc-4139-aaa5-3c70a69d95e8';
PRAGMA integrity_check;
SELECT length(description), typeof(description), labels_json, branch_name, worktree_path FROM tickets WHERE id='a6efa8c8-acdc-4139-aaa5-3c70a69d95e8';
SELECT labels_json FROM tickets WHERE labels_json IS NOT NULL LIMIT 3;
UPDATE tickets SET lane_id = 'prd', updated_at = '2026-12-13T07:21:21.000Z' WHERE id = 'a6efa8c8-acdc-4139-aaa5-3c70a69d95e8';
PRAGMA integrity_check;
SELECT lane_id FROM tickets WHERE id='a6efa8c8-acdc-4139-aaa5-3c70a69d95e8';
```


## 2026-12-13T07:21:52.000Z — ticket #246 (Idea agent, session 46f5e255)
```sql
SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=246;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, labels_json, checklist_json, substr(description,1,900) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' AND description<>'' ORDER BY updated_at DESC LIMIT 1;
.backup '<scratchpad>/db-backup.sqlite'
BEGIN;
UPDATE tickets SET description = CAST(readfile('<scratchpad>/desc.md') AS TEXT), labels_json='["feature","ui"]', updated_at='2026-12-13T07:21:52.000Z' WHERE id='d358bb7b-caca-4cd4-8a7b-fb8547532dc9';
UPDATE tickets SET lane_id='prd', updated_at='2026-12-13T07:21:52.000Z' WHERE id='d358bb7b-caca-4cd4-8a7b-fb8547532dc9';
COMMIT;
PRAGMA integrity_check;
SELECT lane_id, typeof(description), length(description), labels_json, branch_name, worktree_path FROM tickets WHERE id='d358bb7b-caca-4cd4-8a7b-fb8547532dc9';
```

## 2026-12-13T07:21:52.000Z — ticket #252 (Idea agent, session 9afbe009)
```sql
SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=252;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = CAST(readfile('<scratchpad>/desc.md') AS TEXT), labels_json = '["feature"]', updated_at = '2026-12-13T07:21:52.000Z' WHERE id = 'cc96192e-ea65-4d8c-9be5-8ba1351235d8';
UPDATE tickets SET lane_id = 'prd', updated_at = '2026-12-13T07:21:52.000Z' WHERE id = 'cc96192e-ea65-4d8c-9be5-8ba1351235d8';
PRAGMA integrity_check;
SELECT lane_id, typeof(description), length(description), labels_json, branch_name, worktree_path FROM tickets WHERE id='cc96192e-ea65-4d8c-9be5-8ba1351235d8';
```

## 2026-12-13 — ticket #250 PRD agent (session 4dad61b1)
```sql
.schema tickets
SELECT id, lane_id, branch_name, worktree_path, length(description), external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (245,250);
SELECT substr(description, -900) FROM tickets WHERE id='6d6df0a7-700a-432e-83ff-c95678f6bd62';
SELECT description FROM tickets WHERE id='d7f1844e-5ba7-499d-9b04-8bc761e4d7ba';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, instr(description,'docs/prd'), substr(description, instr(description,'docs/prd')-120, 220), external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (240,242,245);
SELECT substr(description,1,300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=245;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/prd-append.md') AS TEXT), lane_id = 'in-development', updated_at = '2026-12-13T07:21:48.000Z' WHERE id = 'd7f1844e-5ba7-499d-9b04-8bc761e4d7ba' AND lane_id = 'prd';
SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='d7f1844e-5ba7-499d-9b04-8bc761e4d7ba';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #259 PRD agent (session daec2f60)
```sql
PRAGMA table_info(tickets);
.tables
SELECT id, lane_id, title, branch_name, worktree_path, length(description), images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=259;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT substr(description, instr(description,'docs/prd')-200, 400) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=250;
SELECT description FROM tickets WHERE id='65480d5d-0841-43e1-9f02-478cd6f2e8bb';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/prd-append.md') AS TEXT), lane_id = 'in-development', updated_at = '2026-12-13T07:24:55.000Z' WHERE id = '65480d5d-0841-43e1-9f02-478cd6f2e8bb' AND lane_id = 'prd';
SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='65480d5d-0841-43e1-9f02-478cd6f2e8bb';
PRAGMA integrity_check;
```

## 2026-12-13T07:25:07.000Z — ticket #244 PRD agent (session f20e27fc)
```sql
.schema tickets
.tables
SELECT number, substr(external_links_json,1,300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY number DESC LIMIT 4;
SELECT id, lane_id, branch_name, worktree_path, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=244;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT substr(description, -700) FROM tickets WHERE id='d7f1844e-5ba7-499d-9b04-8bc761e4d7ba';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/prd-append.md') AS TEXT), lane_id = 'in-development', updated_at = '2026-12-13T07:25:07.000Z' WHERE id = 'a6efa8c8-acdc-4139-aaa5-3c70a69d95e8' AND lane_id = 'prd';
SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='a6efa8c8-acdc-4139-aaa5-3c70a69d95e8';
PRAGMA integrity_check;
```

## 2026-12-13T07:25:36.000Z — ticket #252 PRD agent (session bad4bfcc)
```sql
SELECT id, lane_id, branch_name, worktree_path, length(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=252;
SELECT substr(description, -700) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=250;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/prd-append.md') AS TEXT), lane_id = 'in-development', updated_at = '2026-12-13T07:25:36.000Z' WHERE id = 'cc96192e-ea65-4d8c-9be5-8ba1351235d8' AND lane_id = 'prd';
SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='cc96192e-ea65-4d8c-9be5-8ba1351235d8';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #246 (PRD lane)
```sql
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=246;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.schema tickets
SELECT number, substr(external_links_json,1,300), worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY number DESC LIMIT 2;
SELECT length(description), substr(description,1,400), external_links_json, worktree_path, branch_name FROM tickets WHERE id='d358bb7b-caca-4cd4-8a7b-fb8547532dc9';
SELECT substr(description,-500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=247;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/prd-append.md') AS TEXT), lane_id = 'in-development', updated_at = '2026-12-13T07:26:59.000Z' WHERE id = 'd358bb7b-caca-4cd4-8a7b-fb8547532dc9' AND lane_id = 'prd';
SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='d358bb7b-caca-4cd4-8a7b-fb8547532dc9';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #256 (Design lane, session b90e099a) — read-only, no writes
```sql
.schema tickets
SELECT id, lane_id, title, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=256;
SELECT number, substr(images_json,1,400) FROM tickets WHERE images_json IS NOT NULL AND images_json NOT IN ('','[]') ORDER BY updated_at DESC LIMIT 3;
SELECT id,name,position FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
```

## 2026-12-13 — ticket #255 (In Development, session a2acd197)
```sql
-- real DB, read-only snapshot for isolated app run
.backup '<scratchpad>/userdata/project999.sqlite'
-- scratch copy only
SELECT kind, path FROM user_paths;
DELETE FROM user_paths WHERE kind='scan';
.schema user_paths
SELECT id FROM users LIMIT 3;
INSERT INTO user_paths(user_id,kind,path) VALUES('local','scan','<scratchpad>/projects');

## 2026-12-13 — ticket #251 (session 8b7150c7)
```sql
-- isolated copy (<scratchpad>/userdata/project999.sqlite)
.backup '<scratchpad>/userdata/project999.sqlite'
DELETE FROM user_paths WHERE kind='scan';
INSERT INTO user_paths(user_id,kind,path) VALUES('local','scan','<scratchpad>/projects');
SELECT kind,path FROM user_paths WHERE kind='scan';
```

## 2026-12-13 — ticket #244 (In Development, session 8fbdd703)
```sql
SELECT id, lane_id, title, length(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=244;
SELECT substr(description, -200) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=244;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/note.txt') AS TEXT), updated_at='2026-12-13T07:52:23.000Z' WHERE id='a6efa8c8-acdc-4139-aaa5-3c70a69d95e8';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #252 (session f554615c)
```sql
-- isolated copy (<scratchpad>/userdata/project999.sqlite)
.backup '<scratchpad>/userdata/project999.sqlite'
DELETE FROM user_paths WHERE kind='scan';
INSERT INTO user_paths(user_id,kind,path) VALUES('local','scan','<scratchpad>/projects');
SELECT kind,path FROM user_paths WHERE kind='scan';
```

## 2026-12-13 — ticket #259 (session e3b6356d)
```sql
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=259;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', updated_at='2026-12-13T08:06:36.000Z' WHERE id='65480d5d-0841-43e1-9f02-478cd6f2e8bb';
SELECT lane_id FROM tickets WHERE id='65480d5d-0841-43e1-9f02-478cd6f2e8bb';
PRAGMA integrity_check;
```
-- real DB
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=255;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', updated_at='2026-12-13T08:07:21.000Z' WHERE id='2adb4101-a8a4-49d4-ad27-5a6ea5552965' AND lane_id='in-development';
SELECT lane_id FROM tickets WHERE id='2adb4101-a8a4-49d4-ad27-5a6ea5552965';
PRAGMA integrity_check;
```
```sql
-- real DB
.backup '<scratchpad>/db-backup.sqlite'
SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 251;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id = 'in-pr', updated_at = '2026-12-13T08:14:03.000Z' WHERE id = 'aaa3405f-dd97-4e67-b5af-248bda6a7e8a';
SELECT lane_id FROM tickets WHERE id = 'aaa3405f-dd97-4e67-b5af-248bda6a7e8a';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #252 move to Merge Request (session f554615c)
```sql
-- real DB (ticket move)
.backup '<scratchpad>/db-backup.sqlite'
SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 252;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id = 'in-pr', updated_at = '2026-12-13T08:14:18.000Z' WHERE id = 'cc96192e-ea65-4d8c-9be5-8ba1351235d8';
SELECT lane_id FROM tickets WHERE id = 'cc96192e-ea65-4d8c-9be5-8ba1351235d8';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #250 (In Development, session 5a0e38ab)
```sql
-- isolated copy for the live app check (scratchpad userdata, not the real DB)
.backup '<scratchpad>/userdata/project999.sqlite'
SELECT kind, count(*) FROM user_paths GROUP BY kind;
.schema user_paths
BEGIN; INSERT INTO user_paths SELECT DISTINCT user_id,'scan','<scratchpad>/projects' FROM user_paths WHERE kind='scan'; DELETE FROM user_paths WHERE kind='scan' AND path<>'<scratchpad>/projects'; COMMIT;
SELECT * FROM user_paths WHERE kind='scan';
-- real DB
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=250;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', updated_at='2026-12-13T08:14:52.000Z' WHERE id='d7f1844e-5ba7-499d-9b04-8bc761e4d7ba' AND lane_id='in-development';
SELECT lane_id FROM tickets WHERE id='d7f1844e-5ba7-499d-9b04-8bc761e4d7ba';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #246 (In Development lane)
```sql
SELECT id, lane_id, title, pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=246;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id = 'in-pr', pull_request_url = 'https://github.com/notTag/ProjectTrackerElectronApp/pull/286', updated_at = '2026-12-13T08:16:02.000Z' WHERE id = 'd358bb7b-caca-4cd4-8a7b-fb8547532dc9' AND lane_id = 'in-development';
SELECT lane_id, pull_request_url FROM tickets WHERE id='d358bb7b-caca-4cd4-8a7b-fb8547532dc9';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #255 verification (session a2acd197)
```sql
-- real DB, read-only snapshot
.backup '<scratchpad>/userdata/project999.sqlite'
-- scratch copy only
DELETE FROM user_paths WHERE kind='scan';
INSERT INTO user_paths(user_id,kind,path) VALUES('local','scan','<scratchpad>/projects');
```

## 2026-12-13 — ticket #259 merge request (session 314754ca)
```sql
SELECT id, lane_id, agent_run_json, pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=259;
PRAGMA table_info(tickets);
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
```

## 2026-12-13 — ticket #259 merge request review (session 4023ffb1)
```sql
SELECT id, lane_id, pr_url, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=259; -- failed: no pr_url column
PRAGMA table_info(tickets);
SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=259;
SELECT pull_request_url FROM tickets WHERE id='65480d5d-0841-43e1-9f02-478cd6f2e8bb';

## 2026-12-13 — ticket #246 merge request (session 73d269a8)
```sql
SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=246;
PRAGMA table_info(tickets);
SELECT pull_request_url FROM tickets WHERE id='d358bb7b-caca-4cd4-8a7b-fb8547532dc9';
```

## 2026-12-13 — ticket #250 merge request review (session 9bf55d64)
```sql
SELECT id, lane_id, agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=250; -- failed: no pr_url column
SELECT name FROM pragma_table_info('tickets');
SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=250;
SELECT pull_request_url, pull_request_state FROM tickets WHERE id='d7f1844e-5ba7-499d-9b04-8bc761e4d7ba';
```

## 2026-12-13 — ticket #248 idea, run 2 (session 2f5717a0)
```sql
.schema tickets
SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=248;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT description FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), updated_at='2026-12-13T18:15:27.000Z' WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
PRAGMA integrity_check;
SELECT typeof(description), instr(description,'gemini-4-neon')>0, lane_id FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
```

## 2026-12-13 — ticket #261 idea (session 6a6c4af3)
```sql
SELECT name FROM pragma_table_info('tickets');
SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=261;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.tables
SELECT name FROM pragma_table_info('projects');
SELECT number, COUNT(*) FROM tickets GROUP BY number HAVING COUNT(*)>1 ORDER BY number DESC LIMIT 5;
SELECT sql FROM sqlite_master WHERE name IN ('projects','project_paths');
SELECT name FROM projects WHERE path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = CAST(readfile('<scratchpad>/t261-desc.md') AS TEXT), branch_name = 't261-cross-project-ticket', worktree_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t261', updated_at = '<ts>' WHERE id = 'b5027bf6-eef5-4085-a844-aea44cd68f1a';
SELECT lane_id, branch_name, worktree_path, length(description), typeof(description) FROM tickets WHERE id='b5027bf6-eef5-4085-a844-aea44cd68f1a';
PRAGMA integrity_check;
UPDATE tickets SET lane_id = 'prd', updated_at = '2026-12-13T18:15:34.000Z' WHERE id = 'b5027bf6-eef5-4085-a844-aea44cd68f1a';
SELECT lane_id FROM tickets WHERE id='b5027bf6-eef5-4085-a844-aea44cd68f1a';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #259 merge request review, cont. (session 4023ffb1)
```sql
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE id='65480d5d-0841-43e1-9f02-478cd6f2e8bb';
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id='in-dev', updated_at='2026-12-13T18:15:35.000Z' WHERE id='65480d5d-0841-43e1-9f02-478cd6f2e8bb';
PRAGMA integrity_check;
-- isolated app-run copy only: DELETE FROM user_paths WHERE kind='scan';
```

## 2026-12-13 — ticket #253 PRD (session ce289b9f)
```sql
SELECT name FROM pragma_table_info('tickets');
SELECT id, lane_id, substr(description,1,80), length(prd), worktree_path, branch FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=253; -- failed: no prd column
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, external_links_json, substr(description, -300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=245;
SELECT id, lane_id, branch_name, worktree_path, external_links_json, full_auto, move_to_lane_id, length(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=253;
-- .backup to scratchpad
UPDATE tickets SET description = description || char(10) || char(10) || '---' || char(10) || char(10) || CAST(readfile('<worktree>/docs/prd/t253-new-project-button.md') AS TEXT), lane_id = 'in-development', updated_at = '2026-12-13T18:16:08.000Z' WHERE id = '58da4a07-8366-45d9-9663-107527b7613a' AND lane_id = 'prd';
SELECT lane_id, length(description), typeof(description), worktree_path FROM tickets WHERE id='58da4a07-8366-45d9-9663-107527b7613a';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #261 PRD (session f5f5d384)
```sql
SELECT id, lane_id, title, branch_name, worktree_path, length(description) FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 261;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT path, name FROM projects WHERE path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT number, count(*) FROM tickets GROUP BY number HAVING count(*) > 1 ORDER BY number LIMIT 40;
SELECT external_links_json, substr(description, -400) FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 245;
SELECT group_concat(name, ',') FROM pragma_table_info('tickets');
SELECT number, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%.md%' LIMIT 3;
SELECT id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=260;
SELECT images_json FROM tickets WHERE id='b5027bf6-eef5-4085-a844-aea44cd68f1a';
.backup '<scratchpad>/db-backup.sqlite'
SELECT description FROM tickets WHERE id='b5027bf6-eef5-4085-a844-aea44cd68f1a';
UPDATE tickets SET description = CAST(readfile('<scratchpad>/desc.md') AS TEXT), images_json = json_array('<attachments>/b5027bf6-eef5-4085-a844-aea44cd68f1a/615362b0-38e1-4bab-8d5f-34e14e2858da/PRD-t261-cross-project-ticket.md'), updated_at = '2026-12-13T18:18:30.000Z' WHERE id = 'b5027bf6-eef5-4085-a844-aea44cd68f1a';
SELECT lane_id, typeof(description), length(description), images_json FROM tickets WHERE id='b5027bf6-eef5-4085-a844-aea44cd68f1a';
PRAGMA integrity_check;
UPDATE tickets SET lane_id = 'in-development', updated_at = '2026-12-13T18:18:42.000Z' WHERE id = 'b5027bf6-eef5-4085-a844-aea44cd68f1a';
SELECT lane_id FROM tickets WHERE id='b5027bf6-eef5-4085-a844-aea44cd68f1a';
PRAGMA integrity_check;
```

## 2026-12-13 — Ticket #256 Design lane (session f09088ab)
```sql
SELECT id, lane_id, title, branch_name, worktree_path, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=256;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%Design %' ORDER BY number DESC LIMIT 3;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET images_json = CAST(readfile('<scratchpad>/images.json') AS TEXT), updated_at = '2026-12-13T18:20:28.000Z' WHERE id = '8afca225-1fc9-4c89-9fc2-49b7a1b0023b' AND (images_json IS NULL OR images_json IN ('','[]'));  -- Design 1 (ticket modal), Design 2 (lane settings)
SELECT lane_id, typeof(images_json), images_json FROM tickets WHERE id='8afca225-1fc9-4c89-9fc2-49b7a1b0023b';
PRAGMA integrity_check;
UPDATE tickets SET lane_id = 'in-development', updated_at = '2026-12-13T18:22:50.000Z' WHERE id = '8afca225-1fc9-4c89-9fc2-49b7a1b0023b' AND lane_id = '85cbe823-60ff-4ab2-9268-6e025800da00';  -- Design → In Development
SELECT lane_id FROM tickets WHERE id='8afca225-1fc9-4c89-9fc2-49b7a1b0023b';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #246 merge request, cont. (session 73d269a8)
```sql
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=246;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id='in-dev', updated_at='2026-12-13T18:22:54.000Z' WHERE id='d358bb7b-caca-4cd4-8a7b-fb8547532dc9';
PRAGMA integrity_check;
-- scratch copy only (app run): DELETE FROM user_paths WHERE kind='scan';
```

## 2026-12-13 — ticket #244 in development (session 8125f305)
```sql
-- isolated app-run copy only: DELETE FROM user_paths WHERE kind='scan';
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=244;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id='in-pr', updated_at='2026-12-13T18:23:36.000Z' WHERE id='a6efa8c8-acdc-4139-aaa5-3c70a69d95e8';
SELECT lane_id FROM tickets WHERE id='a6efa8c8-acdc-4139-aaa5-3c70a69d95e8';
PRAGMA integrity_check;
```

# DB queries — ticket #260 (session c0b572ae, 2026-12-13)

DB: ~/Library/Application Support/Project999/project999.sqlite

```sql
SELECT id, lane_id, title, branch, worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=260; -- failed: no column branch
PRAGMA table_info(tickets);
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT id, lane_id, title, description, branch_name, worktree_path, checklist_json, labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=260;
SELECT number, lane_id, description FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' ORDER BY updated_at DESC LIMIT 1;
.backup '<scratchpad>/db-backup.sqlite'
BEGIN;
UPDATE tickets SET description = CAST(readfile('<scratchpad>/desc.md') AS TEXT), branch_name = 't260-ticket-modal-ui', worktree_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t260', updated_at = '2026-12-13T07:21:06.000Z' WHERE id = 'c1d6a230-97b3-42d3-a4e1-4fad277f4414';
COMMIT;
PRAGMA integrity_check;
SELECT lane_id, branch_name, worktree_path, length(description) FROM tickets WHERE id='c1d6a230-97b3-42d3-a4e1-4fad277f4414';
UPDATE tickets SET lane_id = 'prd', updated_at = '2026-12-13T07:21:26.000Z' WHERE id = 'c1d6a230-97b3-42d3-a4e1-4fad277f4414';
PRAGMA integrity_check;
SELECT lane_id FROM tickets WHERE id='c1d6a230-97b3-42d3-a4e1-4fad277f4414';
```

# DB queries — ticket #260 PRD lane (session 6990c079, 2026-12-13)

```sql
SELECT id, lane_id, branch_name, worktree_path, length(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=260;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT group_concat(name, ',') FROM pragma_table_info('tickets');
SELECT attachments_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (245,260); -- failed: no column attachments_json
SELECT number, images_json, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (245,260);
SELECT number, substr(description, instr(description,'PRD')-60, 200) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=245;
SELECT number, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%.md%' LIMIT 3;
SELECT description FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=260;
SELECT number, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%prd%' LIMIT 3;
SELECT description FROM tickets WHERE id='c1d6a230-97b3-42d3-a4e1-4fad277f4414';
SELECT images_json FROM tickets WHERE id='c1d6a230-97b3-42d3-a4e1-4fad277f4414';
.backup '<scratchpad>/db-backup.sqlite'
BEGIN; UPDATE tickets SET description = CAST(readfile('<scratchpad>/desc.md') AS TEXT), images_json = CAST(readfile('<scratchpad>/images.json') AS TEXT), updated_at = '2026-12-13T07:27:28.000Z' WHERE id = 'c1d6a230-97b3-42d3-a4e1-4fad277f4414'; COMMIT;
PRAGMA integrity_check;
SELECT lane_id, length(description), typeof(images_json), images_json FROM tickets WHERE id='c1d6a230-97b3-42d3-a4e1-4fad277f4414';
UPDATE tickets SET lane_id = 'in-development', updated_at = '2026-12-13T07:27:46.000Z' WHERE id = 'c1d6a230-97b3-42d3-a4e1-4fad277f4414';
PRAGMA integrity_check;
SELECT lane_id FROM tickets WHERE id='c1d6a230-97b3-42d3-a4e1-4fad277f4414';
```

## Session 1dc4abe2 (In Development, 2026-12-13)

```sql
.backup '<scratchpad>/userdata/project999.sqlite'   -- isolated copy for local app run
SELECT number, lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=260;   -- on the copy
```
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=260;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', updated_at='2026-12-13T08:16:58.000Z' WHERE id='c1d6a230-97b3-42d3-a4e1-4fad277f4414';
SELECT lane_id FROM tickets WHERE id='c1d6a230-97b3-42d3-a4e1-4fad277f4414';
PRAGMA integrity_check;
```

## Merge Request lane (background session, 2026-12-13)

```sql
SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 260; -- not run: sqlite3 needs approval in this session
```

# DB queries — ticket #260 Merge Request lane (session 83eee487, 2026-12-13)

```sql
SELECT id, lane_id, agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=260; -- failed: no column pr_url
SELECT group_concat(name, ',') FROM pragma_table_info('tickets');
SELECT id, lane_id, agent_run_json, github_pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=260; -- failed: no column github_pr_url
SELECT id, lane_id, agent_run_json, pull_request_url, pull_request_state FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=260;
-- isolated copy only (<scratchpad>/userdata/project999.sqlite):
.backup '<scratchpad>/userdata/project999.sqlite'
SELECT kind, path FROM user_paths;
UPDATE user_paths SET path='<scratchpad>/projects' WHERE kind='scan' AND rowid=(SELECT min(rowid) FROM user_paths WHERE kind='scan'); DELETE FROM user_paths WHERE kind='scan' AND path!='<scratchpad>/projects';
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=260; -- ownership re-check (x2)
.backup '<scratchpad>/db-backup.sqlite'
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id='in-dev', updated_at='2026-12-13T18:25:36.000Z' WHERE id='c1d6a230-97b3-42d3-a4e1-4fad277f4414';
PRAGMA integrity_check;
SELECT lane_id FROM tickets WHERE id='c1d6a230-97b3-42d3-a4e1-4fad277f4414';
```

## 2026-12-13 — ticket #251 merge request (session c0386d64)
```sql
SELECT id, lane_id, agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=251; -- failed: no pr_url column
SELECT name FROM pragma_table_info('tickets');
SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=251;
SELECT pull_request_url FROM tickets WHERE id='aaa3405f-dd97-4e67-b5af-248bda6a7e8a';
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=251; -- x2
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-dev', updated_at='2026-12-13T18:26:xx.000Z' WHERE id='aaa3405f-dd97-4e67-b5af-248bda6a7e8a';
PRAGMA integrity_check;
SELECT lane_id FROM tickets WHERE id='aaa3405f-dd97-4e67-b5af-248bda6a7e8a';
-- isolated scratch copy only (run-app check)
.backup '<scratchpad>/t251/userdata/project999.sqlite'
DELETE FROM user_paths WHERE kind='scan';
INSERT INTO user_paths(user_id,kind,path) VALUES('local','scan','<scratchpad>/t251/projects');
```

## #255 Merge Request Review — 2026-12-13
```sql
SELECT id, lane_id, agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=255; -- failed: no pr_url column
SELECT name FROM pragma_table_info('tickets');
SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=255;
SELECT pull_request_url FROM tickets WHERE id='2adb4101-a8a4-49d4-ad27-5a6ea5552965';
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=255;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id='in-dev', updated_at='2026-12-13T18:26:51.000Z' WHERE id='2adb4101-a8a4-49d4-ad27-5a6ea5552965';
SELECT lane_id FROM tickets WHERE id='2adb4101-a8a4-49d4-ad27-5a6ea5552965';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #250 merge request review, continued (session 9bf55d64)
```sql
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=250; -- ownership re-checks (x3)
-- isolated app copy only (scratchpad DB): UPDATE user_paths SET path='<scratch>/projects' WHERE kind='scan'; -- failed: UNIQUE constraint
-- isolated app copy only: DELETE FROM user_paths WHERE kind='scan'; INSERT INTO user_paths(user_id,kind,path) ... -- insert failed: no user_id column
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-dev', updated_at='2026-12-13T18:27:16.000Z' WHERE id='d7f1844e-5ba7-499d-9b04-8bc761e4d7ba';
PRAGMA integrity_check;
SELECT lane_id, pull_request_state FROM tickets WHERE id='d7f1844e-5ba7-499d-9b04-8bc761e4d7ba';
```

## 2026-12-13 — ticket #253 in development (session f52bbbb8)
```sql
SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 253;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT name FROM pragma_table_info('tickets');
SELECT branch_name, pull_request_url, pull_request_state FROM tickets WHERE id='58da4a07-8366-45d9-9663-107527b7613a';
SELECT DISTINCT pull_request_state FROM tickets;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t253', pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/289', pull_request_state='open', updated_at='2026-12-13T18:28:22.000Z' WHERE id='58da4a07-8366-45d9-9663-107527b7613a';
PRAGMA integrity_check;
SELECT lane_id, pull_request_state FROM tickets WHERE id='58da4a07-8366-45d9-9663-107527b7613a';
```

## 2026-12-13 — ticket #261 In Development (session 34527a48)
```sql
-- real-data prompt check (bun:sqlite, readonly)
SELECT name FROM projects WHERE path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT id, number, title, lane_id FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 261;
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=261;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', updated_at='2026-12-13T18:28:52.000Z' WHERE id='b5027bf6-eef5-4085-a844-aea44cd68f1a';
SELECT lane_id FROM tickets WHERE id='b5027bf6-eef5-4085-a844-aea44cd68f1a';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #244 merge request review (session a0bf0f7c)
```sql
PRAGMA table_info(tickets);
SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=244;
SELECT pull_request_url, pull_request_state FROM tickets WHERE id='a6efa8c8-acdc-4139-aaa5-3c70a69d95e8';
-- isolated app-run copy only: DELETE FROM user_paths WHERE kind='scan';
-- isolated app-run copy only: SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%workflow%'; PRAGMA table_info(workflows);
-- isolated app-run copy only: SELECT id,name,position FROM workflows WHERE project_path='<main>'; SELECT sql FROM sqlite_master WHERE sql LIKE '%active_workflow%';
-- isolated app-run copy only: UPDATE workflows SET name='Shipping Pipeline Query Debugging Joy Flow' WHERE id=COALESCE((SELECT active_workflow_id FROM projects WHERE path='<main>'),'default') AND project_path='<main>';
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=244;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id='in-dev', updated_at='2026-12-13T18:29:47.000Z' WHERE id='a6efa8c8-acdc-4139-aaa5-3c70a69d95e8' AND lane_id='in-pr';  -- Merge Request Review → In Dev Env
SELECT lane_id FROM tickets WHERE id='a6efa8c8-acdc-4139-aaa5-3c70a69d95e8';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #261 Merge Request Review (session 23276c2c)
```sql
SELECT name FROM pragma_table_info('tickets');
SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 261;
SELECT pull_request_url, pull_request_state FROM tickets WHERE id='b5027bf6-eef5-4085-a844-aea44cd68f1a';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/290', updated_at='<now>' WHERE id='b5027bf6-eef5-4085-a844-aea44cd68f1a';
PRAGMA integrity_check;
```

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
.backup '<scratchpad>/userdata/project999.sqlite'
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

## 2026-12-13 — ticket #256 (In Development lane)
```sql
-- isolated app run, on a scratch copy only
.backup '<scratchpad>/userdata/project999.sqlite'
SELECT name FROM sqlite_master WHERE type='table' AND sql LIKE '%project_path%';
SELECT kind, path FROM user_paths;
SELECT sql FROM sqlite_master WHERE name IN ('project_paths','tickets');
SELECT * FROM project_paths WHERE path LIKE '%electron-app' OR path LIKE '%t256demo' LIMIT 5;
SELECT count(*) FROM tickets WHERE project_path='<scratchpad>/projects/t256demo';
SELECT path FROM projects WHERE path LIKE '%t256demo' OR path LIKE '%ProjectTracker/electron-app';
BEGIN;
UPDATE user_paths SET path='<scratchpad>/projects' WHERE kind='scan' AND path='/Users/nicktag/Code/Projects';
DELETE FROM user_paths WHERE kind='scan' AND path<>'<scratchpad>/projects';
UPDATE projects SET path='<scratchpad>/projects/t256demo' WHERE path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
UPDATE project_members SET project_path='<scratchpad>/projects/t256demo' WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
UPDATE swim_lanes SET project_path='<scratchpad>/projects/t256demo' WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
UPDATE tickets SET project_path='<scratchpad>/projects/t256demo' WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
UPDATE workflows SET project_path='<scratchpad>/projects/t256demo' WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
COMMIT;
PRAGMA foreign_key_check;
PRAGMA integrity_check;
SELECT number, title FROM tickets WHERE title LIKE '%[t256-step]%';
-- lane move (real DB)
SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 256;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id = 'in-pr', pull_request_url = 'https://github.com/notTag/ProjectTrackerElectronApp/pull/291', updated_at = '2026-12-13T18:32:37.000Z' WHERE id = '8afca225-1fc9-4c89-9fc2-49b7a1b0023b';
SELECT lane_id, pull_request_url FROM tickets WHERE id = '8afca225-1fc9-4c89-9fc2-49b7a1b0023b';
PRAGMA integrity_check;
```
-- ownership re-check + post-merge
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt'), lane_id FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 261;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='b5027bf6-eef5-4085-a844-aea44cd68f1a';
SELECT lane_id FROM tickets WHERE id='b5027bf6-eef5-4085-a844-aea44cd68f1a';
PRAGMA integrity_check;
-- app test used an isolated .backup copy (user_paths scan rows repointed to scratch): DELETE FROM user_paths WHERE kind='scan'; INSERT INTO user_paths SELECT 'local','scan','<scratchpad>/projects';

## #253 New project button — Merge Request Review (session 91145c66)
```sql
PRAGMA table_info(tickets);
SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 253;
SELECT pull_request_url FROM tickets WHERE id='58da4a07-8366-45d9-9663-107527b7613a';
-- ownership re-check + post-merge
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 253;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id = 'in-dev', updated_at = '2026-12-13T18:36:47.000Z' WHERE id = '58da4a07-8366-45d9-9663-107527b7613a';
PRAGMA integrity_check;
SELECT lane_id FROM tickets WHERE id='58da4a07-8366-45d9-9663-107527b7613a';
-- app test used an isolated .backup copy: PRAGMA table_info(user_paths); SELECT kind, count(*) FROM user_paths GROUP BY kind; SELECT user_id FROM user_paths LIMIT 1; DELETE FROM user_paths WHERE kind='scan'; INSERT INTO user_paths(user_id,kind,path) VALUES('<user>','scan','<scratchpad>/projects'); SELECT kind,path FROM user_paths WHERE kind='scan';
```

## 2026-12-13 — ticket #256 (Merge Request Review, session 1d51371f)
```sql
-- ownership check (real DB)
SELECT name FROM pragma_table_info('tickets');
SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 256;
-- isolated app run, scratch copy only
.backup '<scratchpad>/userdata/project999.sqlite'
BEGIN;
DELETE FROM user_paths WHERE kind='scan';
INSERT INTO user_paths(user_id,kind,path) VALUES('local','scan','<scratchpad>/projects');
UPDATE projects SET path='<scratchpad>/projects/t256demo' WHERE path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
UPDATE project_members SET project_path='<scratchpad>/projects/t256demo' WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
UPDATE swim_lanes SET project_path='<scratchpad>/projects/t256demo' WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
UPDATE tickets SET project_path='<scratchpad>/projects/t256demo' WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
UPDATE workflows SET project_path='<scratchpad>/projects/t256demo' WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
COMMIT;
PRAGMA integrity_check;
SELECT count(*) FROM tickets WHERE project_path='<scratchpad>/projects/t256demo';
-- (first attempt skipped projects/project_members: app showed an empty board, copy discarded)
SELECT count(*) FROM tickets; SELECT count(*) FROM swim_lanes; SELECT name FROM sqlite_master WHERE type='table';
-- ownership re-check + post-merge lane move (real DB)
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt'), lane_id FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 256;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id = 'in-dev', updated_at = '<now>' WHERE id = '8afca225-1fc9-4c89-9fc2-49b7a1b0023b';
SELECT lane_id FROM tickets WHERE id = '8afca225-1fc9-4c89-9fc2-49b7a1b0023b';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #248 idea, Q1 answered (session 2f5717a0)
```sql
SELECT description FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), updated_at='2026-12-13T19:18:59.000Z' WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26'; -- Q1 answered: Hermes + opencode
PRAGMA integrity_check;
SELECT typeof(description), lane_id FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
```

## 2026-12-13 — ticket #264 idea → PRD (session 4b6f5518)
```sql
SELECT * FROM tickets WHERE id='57b2945e-537c-46a2-8317-d2bc9eea0446';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.schema tickets
SELECT number,description,labels_json,checklist_json,branch_name,worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' AND description<>'' ORDER BY updated_at DESC LIMIT 1;
SELECT description,labels_json,checklist_json FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), labels_json='["feature","board"]', branch_name='t264-hovering-over-a', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t264', lane_id='prd', updated_at='2026-12-13T19:20:35.000Z' WHERE id='57b2945e-537c-46a2-8317-d2bc9eea0446';
PRAGMA integrity_check;
SELECT lane_id, typeof(description), length(description), branch_name, worktree_path, labels_json FROM tickets WHERE id='57b2945e-537c-46a2-8317-d2bc9eea0446';
```

## 2026-12-13 — ticket #263 (Merge Request Review lane, session 8b324cd9)
```sql
SELECT agent_run_json, github_pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=263;  -- no such column
SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=263;
PRAGMA table_info(tickets);
SELECT id, lane_id, pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=263;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/293', updated_at='<now>' WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
SELECT pull_request_url FROM tickets WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
PRAGMA integrity_check;
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-dev', updated_at='2026-12-13T19:33:03.000Z' WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
SELECT lane_id FROM tickets WHERE id='c409b662-9983-4266-8e3e-24fa75b4ce8a';
PRAGMA integrity_check;
```

## 2026-12-13 — ticket #248 idea → prd, Q2 answered (session 2f5717a0)
```sql
SELECT lane_id FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
SELECT description FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), lane_id='prd', updated_at='2026-12-13T20:07:56.000Z' WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
PRAGMA integrity_check;
SELECT typeof(description), lane_id, instr(description,'## Open questions') FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
```

## 2026-12-13 — ticket #248 prd → in-development, PRD attached (session 4850a670)
```sql
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT lane_id, branch_name, worktree_path, external_links_json, length(description) FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
SELECT number, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json IS NOT NULL AND external_links_json!='[]' ORDER BY number DESC LIMIT 4;
SELECT number, substr(description, instr(description,'PRD')-80, 200) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND description LIKE '%docs/prd/%' ORDER BY number DESC LIMIT 2;
SELECT lane_id, instr(description,'## PRD') FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
SELECT description FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), lane_id='in-development', updated_at='2026-12-13T20:09:35.000Z' WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
PRAGMA integrity_check;
SELECT typeof(description), lane_id, instr(description,'## PRD')>0 FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
```

## 2026-12-13 — ticket #248 in-development → in-pr, PR #294 attached (session 394038a3)
```sql
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=248;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/294', updated_at='2026-12-13T20:21:06.000Z' WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
PRAGMA integrity_check;
SELECT lane_id, pull_request_url FROM tickets WHERE id='f879e59e-6be0-44a1-b8bf-48b66b593f26';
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
.backup '<scratchpad>/userdata/project999.sqlite'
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
.backup '<scratchpad>/userdata/project999.sqlite'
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
.backup '<scratchpad>/userdata/project999.sqlite'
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
.backup '<scratchpad>/app/userdata/project999.sqlite'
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
Isolated test-app copy (`<scratch>/userdata/project999.sqlite`):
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
Isolated test-app copy (`<scratch>/userdata/project999.sqlite`):
```sql
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT max(number), (SELECT id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=1) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
INSERT INTO tickets (id, project_path, lane_id, number, title, description, created_at, updated_at, labels_json, checklist_json, agent_id, model, next_lane_rules_json, move_on_complete, version) VALUES ('t266-review-test', '/Users/nicktag/Code/Projects/ProjectTracker/electron-app', 'idea', 9266, 'T266 review test ticket', 'Reply ok and stop. Do not run tools.', '<now>', '<now>', '[]', '[]', 'codex', 'gpt-5', '[{"rule":"","laneId":"prd"}]', 1, NULL);
SELECT number, lane_id, agent_id FROM tickets WHERE id='t266-review-test';
SELECT next_lane_rules_json FROM tickets WHERE id='t266-review-test';
```

## Folded in from SwimlaneAgentPrompt/dbQueryList.md (ticket #249)


### Ticket #249 — Idea lane — 2026-12-13T07:21:52.000Z
- `SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=249;`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t249-desc.md') AS TEXT), updated_at = '2026-12-13T07:21:52.000Z' WHERE id = '932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, branch_name, worktree_path, length(description) FROM tickets WHERE id='932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- Not moved to PRD: open questions remain

### Ticket #249 — Idea lane (re-run) — 2026-12-13
- `SELECT id, lane_id, title, branch FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=249;` (failed: no column `branch`)
- `PRAGMA table_info(tickets);`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT id, lane_id, branch_name, worktree_path, agent_id, labels_json, updated_at FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=249;`
- `SELECT description FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=249;`
- No writes: details, branch + worktree already recorded; not moved to PRD (open questions remain)

### Ticket #249 — Idea lane (answers applied) — 2026-12-13T20:08:46.000Z
- `SELECT description FROM tickets WHERE id='932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t249-desc.md') AS TEXT), lane_id = 'prd', updated_at = '2026-12-13T20:08:46.000Z' WHERE id = '932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(description), branch_name, worktree_path FROM tickets WHERE id='932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- Moved idea → prd (open questions resolved by user)

### Ticket #249 — PRD lane — 2026-12-13T20:10:15.000Z
- `.schema tickets`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, substr(external_links_json,1,300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY number DESC LIMIT 3;`
- `SELECT lane_id, branch_name, worktree_path, external_links_json FROM tickets WHERE id='932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- `SELECT substr(description, instr(description,'PRD')-80, 300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=242;`
- `SELECT number, substr(description, instr(description,'docs/prd')-60, 200) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND description LIKE '%docs/prd%' ORDER BY number DESC LIMIT 2;`
- `SELECT lane_id FROM tickets WHERE id='932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- `SELECT description FROM tickets WHERE id='932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t249-desc.md') AS TEXT), lane_id = 'in-development', updated_at = '2026-12-13T20:10:15.000Z' WHERE id = '932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(description), branch_name, worktree_path FROM tickets WHERE id='932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- Moved prd → in-development (no design, 0 open questions)

### #249 In Development (session 5650de6e) — dropped
- `SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 249;`
- `SELECT description FROM tickets WHERE id = '932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- `SELECT branch_name, worktree_path FROM tickets WHERE id = '932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- `SELECT quote(branch_name), quote(worktree_path), count(*) FROM tickets WHERE branch_name IS NULL OR branch_name = '' GROUP BY 1,2;`
- `.schema tickets`
- `.backup '<scratchpad>/db-backup.sqlite'` (x2)
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t249-desc.md') AS TEXT), branch_name = NULL, worktree_path = NULL, updated_at = '2026-12-14T01:17:29.000Z' WHERE id = '932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t249-desc.md') AS TEXT), branch_name = 't249-claude-code-running', worktree_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t249', updated_at = '2026-12-14T01:17:55.000Z' WHERE id = '932e6576-6dbd-46f9-af78-8bf5fa854bd1';` (restored: branch/worktree deletion not yet approved)
- `PRAGMA integrity_check;` (x2)
- `SELECT lane_id, typeof(description), quote(branch_name), quote(worktree_path) FROM tickets WHERE id='932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
- No lane move (stays in-development)
- User approved drop + deletion:
  - `SELECT description FROM tickets WHERE id = '932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
  - `.backup '<scratchpad>/db-backup.sqlite'`
  - `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t249-desc.md') AS TEXT), branch_name = NULL, worktree_path = NULL, updated_at = '2026-12-14T02:06:04.000Z' WHERE id = '932e6576-6dbd-46f9-af78-8bf5fa854bd1';`
  - `PRAGMA integrity_check;`
  - `SELECT lane_id, typeof(description), quote(branch_name), quote(worktree_path) FROM tickets WHERE id='932e6576-6dbd-46f9-af78-8bf5fa854bd1';`

### #268 Idea (session 720b09c2)
- `SELECT * FROM tickets WHERE id='1480bdc7-3f0b-414a-b731-f0925815753c';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number,title,substr(description,1,1500) d,labels_json,checklist_json,branch_name,worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' ORDER BY updated_at DESC LIMIT 1;`
- `SELECT number,lane_id,title,substr(description,1,1800) d,labels_json,checklist_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id NOT IN ('idea','backlog') AND length(description)>300 ORDER BY updated_at DESC LIMIT 1;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t268-desc.md') AS TEXT), branch_name = 't268-workflow-settings-should', worktree_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t268', lane_id = 'prd', updated_at = '2026-12-14T02:49:39.000Z' WHERE id = '1480bdc7-3f0b-414a-b731-f0925815753c';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='1480bdc7-3f0b-414a-b731-f0925815753c';`
- Moved idea → prd (0 open questions)

### #268 Product Requirements Document (session aa89aa62)
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `PRAGMA table_info(tickets);`
- `SELECT number, external_links_json, substr(description, instr(description,'PRD')-80, 250) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND description LIKE '%docs/prd/%' ORDER BY updated_at DESC LIMIT 2;`
- `SELECT lane_id, branch_name, worktree_path, external_links_json, full_auto FROM tickets WHERE id='1480bdc7-3f0b-414a-b731-f0925815753c';`
- `SELECT description FROM tickets WHERE id='1480bdc7-3f0b-414a-b731-f0925815753c';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t268-desc.md') AS TEXT), lane_id = 'in-development', updated_at = '2026-12-14T02:51:35.000Z' WHERE id = '1480bdc7-3f0b-414a-b731-f0925815753c';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='1480bdc7-3f0b-414a-b731-f0925815753c';`
- Moved prd → in-development (0 open questions)
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = replace(description, ', uncommitted until dev picks it up', ', committed 047f84e'), updated_at = '2026-12-14T02:51:50.000Z' WHERE id = '1480bdc7-3f0b-414a-b731-f0925815753c';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, instr(description,'committed 047f84e')>0 FROM tickets WHERE id='1480bdc7-3f0b-414a-b731-f0925815753c';`

### #268 In Development (session 039a3bab)
- `bun run test-app --ticket 1480bdc7-3f0b-414a-b731-f0925815753c` — script's own `.backup` of live DB + `SELECT` of the ticket's `agent_run_json` spaceId
- Isolated copy only: `SELECT kind, path FROM user_paths WHERE kind='scan';`
- Isolated copy only: `SELECT path FROM projects WHERE path LIKE '%test-board%';`
- `SELECT id, lane_id, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=268;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT group_concat(name, ',') FROM pragma_table_info('tickets');`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/299', pull_request_state='open', updated_at='2026-12-14T02:56:50.000Z' WHERE id='1480bdc7-3f0b-414a-b731-f0925815753c';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, pull_request_url, pull_request_state FROM tickets WHERE id='1480bdc7-3f0b-414a-b731-f0925815753c';`
- `SELECT DISTINCT pull_request_state FROM tickets WHERE pull_request_state IS NOT NULL;`
- Moved in-development → in-pr (0 open questions)

### #268 Merge Request Review (session 85357670)
- `SELECT agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=268;` (failed: no `pr_url` column)
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=268;`
- `PRAGMA table_info(tickets);`
- `SELECT pull_request_url, lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=268;`
- Isolated test-app copy only: `SELECT DISTINCT project_path FROM swim_lanes LIMIT 5;`
- Isolated test-app copy only (x2): `UPDATE tickets SET agent_run_json = NULL WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND json_extract(agent_run_json,'$.status')='running';`

## #269 Settings panel updates — Idea lane (2026-12-14)
- `SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=269;`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.schema tickets`
- `SELECT number, substr(description,1,1500) d, labels_json, checklist_json, branch_name, worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' ORDER BY updated_at DESC LIMIT 1;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t269-desc.md') AS TEXT), branch_name = 't269-settings-panel-updates', worktree_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t269', lane_id = 'prd', updated_at = '2026-12-14T02:49:40.000Z' WHERE id = '2bd4ca1c-219f-4627-a2af-135b94708338';` (idea → prd)
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(description), branch_name, worktree_path FROM tickets WHERE id='2bd4ca1c-219f-4627-a2af-135b94708338';`

## #269 Settings panel updates — PRD lane (2026-12-14, session d63fd838)
- `.schema tickets`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, external_links_json, substr(description, -400) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (SELECT number FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND description LIKE '%docs/prd/%' ORDER BY updated_at DESC LIMIT 2);`
- `SELECT lane_id, branch_name, worktree_path, external_links_json, checklist_json FROM tickets WHERE id='2bd4ca1c-219f-4627-a2af-135b94708338';`
- `SELECT description FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=266;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t269-desc.md') AS TEXT), lane_id = 'in-development', updated_at = '2026-12-14T02:51:43.000Z' WHERE id = '2bd4ca1c-219f-4627-a2af-135b94708338';` (prd → in-development)
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(description), branch_name, worktree_path FROM tickets WHERE id='2bd4ca1c-219f-4627-a2af-135b94708338';`

## #269 Settings panel updates — In Development lane (2026-12-14, session 6db5a4e1)
- `SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 269;`
- `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id = 'in-pr', updated_at = '2026-12-14T02:57:42.000Z' WHERE id = '2bd4ca1c-219f-4627-a2af-135b94708338';` (in-development → in-pr)
- `PRAGMA integrity_check;`
- `SELECT lane_id, updated_at FROM tickets WHERE id = '2bd4ca1c-219f-4627-a2af-135b94708338';`
- Test app (`bun run test-app --ticket 2bd4ca1c-…`) made its own isolated DB copy via the script's backup + scan-path rewrite; no writes to the live DB

## #269 Settings panel updates — Merge Request Review lane (2026-12-14, session f03f3465)
- `SELECT agent_run_json, github_pr_url, lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=269;` (failed: no such column `github_pr_url`)
- `SELECT group_concat(name, ',') FROM pragma_table_info('tickets');`
- `SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=269;` (ownership check: sessionId f03f3465, startedAt 2026-12-14T02:57:44.718Z)
- `SELECT pull_request_url FROM tickets WHERE id='2bd4ca1c-219f-4627-a2af-135b94708338';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/300', updated_at='2026-12-14T02:58:26.000Z' WHERE id='2bd4ca1c-219f-4627-a2af-135b94708338';`
- `PRAGMA integrity_check;`
- `SELECT pull_request_url, lane_id FROM tickets WHERE id='2bd4ca1c-219f-4627-a2af-135b94708338';`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- Pre-merge ownership re-check: `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=269;`
- Post-merge move (in-pr → in-dev): `.backup '<scratchpad>/db-backup.sqlite'`, then `UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='2bd4ca1c-219f-4627-a2af-135b94708338';`, `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='2bd4ca1c-219f-4627-a2af-135b94708338';`
- Test app (`bun run test-app --ticket 2bd4ca1c-…`) used its own isolated DB copy; no writes to the live DB

### #270 Idea (session 6ee1a657)
- `SELECT * FROM tickets WHERE id='0302167c-73b4-47b5-a0fe-371866d47ce9';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `PRAGMA table_info(tickets);`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t270-desc.md') AS TEXT), branch_name = 't270-add-the-ticket', worktree_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t270', lane_id = 'prd', updated_at = '2026-12-14T02:49:16.000Z' WHERE id = '0302167c-73b4-47b5-a0fe-371866d47ce9';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(description), branch_name, worktree_path FROM tickets WHERE id='0302167c-73b4-47b5-a0fe-371866d47ce9';`
- Moved idea → prd (0 open questions)

### #270 Product Requirements Document (session a58c6ace)
- `.schema tickets`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT id,lane_id,branch_name,worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=270;`
- `SELECT description FROM tickets WHERE id='0302167c-73b4-47b5-a0fe-371866d47ce9';` (x2)
- `SELECT number, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (264,266);`
- `SELECT number, instr(description,'docs/prd'), substr(description, instr(description,'docs/prd')-60, 140) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (264,266);`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t270-desc.md') AS TEXT), lane_id = 'in-development', updated_at = '2026-12-14T02:51:55.000Z' WHERE id = '0302167c-73b4-47b5-a0fe-371866d47ce9';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(description), branch_name, worktree_path, substr(description,-140) FROM tickets WHERE id='0302167c-73b4-47b5-a0fe-371866d47ce9';`
- Moved prd → in-development (no design, 0 open questions)

### #270 In Development (session 3c8e6cba)
- `SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 270;`
- `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id = 'in-pr', updated_at = '2026-12-14T02:58:04.000Z' WHERE id = '0302167c-73b4-47b5-a0fe-371866d47ce9';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='0302167c-73b4-47b5-a0fe-371866d47ce9';`
- Isolated test-app DB copy: title edits via the app UI (Done/Cancel check), copy deleted after
- Moved in-development → in-pr (0 open questions)

### #270 Merge Request Review (session f5a84236)
- `SELECT agent_run_json, github_pr_url FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 270;` (failed: no such column)
- `PRAGMA table_info(tickets);`
- `SELECT agent_run_json FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 270;`
- `SELECT pull_request_url, lane_id FROM tickets WHERE id='0302167c-73b4-47b5-a0fe-371866d47ce9';`
- Isolated test-app DB copy: title edits via the app UI (Done keeps, Cancel reverts), `SELECT title FROM tickets WHERE id='0302167c-73b4-47b5-a0fe-371866d47ce9';` (x4, copy), copy deleted after
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET pull_request_url = 'https://github.com/notTag/ProjectTrackerElectronApp/pull/301', updated_at = '2026-12-14T03:01:51.000Z' WHERE id = '0302167c-73b4-47b5-a0fe-371866d47ce9';`
- `PRAGMA integrity_check;`
- `SELECT pull_request_url FROM tickets WHERE id='0302167c-73b4-47b5-a0fe-371866d47ce9';`

### #270 Merge Request Review, post-merge (session f5a84236)
- `SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 270;` (ownership re-check, unchanged)
- `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT lane_id FROM tickets WHERE id='0302167c-73b4-47b5-a0fe-371866d47ce9';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id = 'in-dev', updated_at = '2026-12-14T03:03:33.000Z' WHERE id = '0302167c-73b4-47b5-a0fe-371866d47ce9';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='0302167c-73b4-47b5-a0fe-371866d47ce9';`
- Moved in-pr → in-dev after PR #301 merged
### #267 Idea (session 3aa56d1c)
- `SELECT * FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 267;`
- `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `PRAGMA table_info(tickets);`
- `SELECT number, lane_id, substr(description,1,900), branch_name, worktree_path, labels_json, checklist_json FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 266;`
- `SELECT number, substr(description,1,600), branch_name, worktree_path, labels_json FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id = 'prd' ORDER BY updated_at DESC LIMIT 1;`
- `SELECT number, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND (title LIKE '%jev%' OR description LIKE '%jev%' OR description LIKE '%grok%' OR title LIKE '%model%');`
- `SELECT number, lane_id, substr(description,1,1200) FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (89,172);`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t267-desc.md') AS TEXT), branch_name = 't267-api-keys-settings', worktree_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t267', labels_json = '["ui","feature","settings"]', updated_at = '2026-12-14T02:49:41.000Z' WHERE id = 'a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(description), length(description), branch_name, worktree_path, labels_json FROM tickets WHERE id = 'a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- No lane move: 1 open question (Jev), stays idea
- Jev answered (jevai.net):
  - `SELECT lane_id, updated_at FROM tickets WHERE id = 'a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
  - `SELECT description FROM tickets WHERE id = 'a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
  - `.backup '<scratchpad>/db-backup.sqlite'`
  - `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t267-desc.md') AS TEXT), lane_id = 'prd', updated_at = '2026-12-14T23:39:54.000Z' WHERE id = 'a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
  - `PRAGMA integrity_check;`
  - `SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id = 'a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
  - Moved idea → prd (0 open questions)

### #267 PRD (session cbf665c2)
- `SELECT id, lane_id, title, length(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=267;`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.schema tickets`
- `SELECT description, '---', branch_name, worktree_path, external_links_json FROM tickets WHERE id='a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- `SELECT substr(description, -600), '|', external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=266;`
- `SELECT images_json FROM tickets WHERE id='f79f3c7c-18ae-403f-a028-5749b2071ea5';`
- `SELECT quote(images_json) FROM tickets WHERE id='a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- `SELECT lane_id, quote(images_json) FROM tickets WHERE id='a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET images_json = json_insert(COALESCE(images_json,'[]'),'$[#]','<attachments>/a2b40657-b3ee-4ff5-b48c-9db8da466d87/4ef90eed-5ccb-468e-8f85-03d25ddcb74a/PRD-t267-api-keys-settings.md'), lane_id = 'in-development', updated_at = '2026-12-14T23:42:02.000Z' WHERE id = 'a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, images_json, branch_name, worktree_path FROM tickets WHERE id='a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- Moved prd → in-development (0 open questions)

### #267 In Development (session dd961259)
- `bun run test-app --ticket a2b40657-b3ee-4ff5-b48c-9db8da466d87` — script's own `.backup` of live DB + `SELECT` of the ticket's `agent_run_json` spaceId; isolated copy only: scan-path `UPDATE` on `user_paths`
- `SELECT id, lane_id, move_to_lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=267;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET move_to_lane_id = 'prd', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = 'a2b40657-b3ee-4ff5-b48c-9db8da466d87' AND lane_id = 'in-development';`
- `UPDATE tickets SET lane_id = 'prd', pull_request_url = '<pr-url>', pull_request_state = 'open', updated_at = '<now>' WHERE id = 'a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id, pull_request_url, pull_request_state FROM tickets WHERE id = 'a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- Moved in-development → prd (Next Lane rule "always → prd"; 0 open questions)

### #267 PRD re-entry (session 3e53835c)
- `SELECT id, lane_id, title, length(description), updated_at FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=267;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT * FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id IN ('in-development','prd');`
- `SELECT lane_id, move_to_lane_id, branch_name, worktree_path, pull_request_url, pull_request_state, images_json FROM tickets WHERE id='a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- `SELECT substr(description, -700) FROM tickets WHERE id='a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- No writes: PRD attachment file refreshed in place (images_json unchanged); ticket left in prd pending open question
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', move_to_lane_id=NULL, updated_at='<now>' WHERE id='a2b40657-b3ee-4ff5-b48c-9db8da466d87' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, quote(move_to_lane_id), updated_at FROM tickets WHERE id='a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- Moved prd → in-pr, cleared move_to_lane_id (user answer via orchestrator)

### #271 Idea (session 6a725bd9)
- `SELECT * FROM tickets WHERE id='c5a5b49e-2f13-43cc-a219-b208d3cd4637';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, labels_json, branch_name, worktree_path, substr(description,1,600) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id IN ('prd','in-development') AND description<>'' ORDER BY updated_at DESC LIMIT 1;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = CAST(readfile('<scratchpad>/t271-description.md') AS TEXT), labels_json = '["ui","settings","cleanup"]', branch_name = 't271-settings-workflow-default', worktree_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t271', lane_id = 'prd', updated_at = '<now>' WHERE id = 'c5a5b49e-2f13-43cc-a219-b208d3cd4637' AND lane_id = 'idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, labels_json, branch_name, worktree_path, typeof(description), length(description) FROM tickets WHERE id='c5a5b49e-2f13-43cc-a219-b208d3cd4637';`
- Moved idea → prd (0 open questions)

### #271 PRD (session e1ea0eef)
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT images_json FROM tickets WHERE id='a2b40657-b3ee-4ff5-b48c-9db8da466d87';`
- `SELECT lane_id, move_to_lane_id, images_json FROM tickets WHERE id='c5a5b49e-2f13-43cc-a219-b208d3cd4637';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET images_json = json_insert(images_json, '$[#]', '<attachments>/c5a5b49e-2f13-43cc-a219-b208d3cd4637/e55fa7a1-7709-4a7f-9dfe-756941e7164c/PRD-t271-settings-workflow-default.md'), lane_id='in-development', updated_at='<now>' WHERE id='c5a5b49e-2f13-43cc-a219-b208d3cd4637' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, branch_name, worktree_path, images_json FROM tickets WHERE id='c5a5b49e-2f13-43cc-a219-b208d3cd4637';`
- PRD attached; moved prd → in-development (0 open questions)

### #271 In Development (session 77bfb5e6)
- `.backup '<scratchpad>/db-backup.sqlite'`
- `SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 271;`
- `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='c5a5b49e-2f13-43cc-a219-b208d3cd4637' AND lane_id='in-development';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, updated_at FROM tickets WHERE id='c5a5b49e-2f13-43cc-a219-b208d3cd4637';`
- Moved in-development → in-pr; PR #304 (0 open questions)

## 2026-12-15 — ticket #273 (session 998b4423)
```sql
SELECT * FROM tickets WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7';
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, lane_id, substr(description,1,1800) d, labels_json, checklist_json, branch_name, worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' AND description<>'' ORDER BY updated_at DESC LIMIT 1;
SELECT substr(description,1,400) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=270;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t273-desc.md') AS TEXT), labels_json='["ui","feature","agents"]', branch_name='t273-every-ticket-should', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t273', updated_at='2026-12-15T02:03:56.000Z' WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7';
SELECT lane_id, typeof(description), length(description), labels_json, branch_name, worktree_path FROM tickets WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7';
PRAGMA integrity_check;
UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7';
SELECT lane_id FROM tickets WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7';
PRAGMA integrity_check;
```

## 2026-12-15 — ticket #273 PRD lane (session ba14a28e)
```sql
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
PRAGMA table_info(tickets);
SELECT number, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%prd%' ORDER BY updated_at DESC LIMIT 2;
SELECT images_json, agent_run_json, worktree_path, branch_name, move_to_lane_id, full_auto FROM tickets WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET images_json=json_array('<attachments>/869fe9f5-b5b5-432f-a4a9-6675d60e76a7/23995b0d-fde5-47d8-8d46-59910df03a55/PRD-t273-go-to-agent-tab.md'), lane_id='in-development', updated_at='2026-12-15T02:05:37.000Z' WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7' AND lane_id='prd';
SELECT lane_id, images_json, branch_name, worktree_path FROM tickets WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7';
PRAGMA integrity_check;
```
- Attached PRD, moved prd → in-development (0 open questions)

## 2026-12-15 — ticket #273 In Development lane (session 00f24c9e)
```sql
SELECT id, lane_id, pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', pull_request_url='<pr-url>', updated_at='<now>' WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7' AND lane_id='in-development';
SELECT lane_id, pull_request_url FROM tickets WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7';
PRAGMA integrity_check;
```
- Moved in-development → in-pr

## 2026-12-15 — ticket #273 Merge Request Review lane (session 36147193)
```sql
SELECT agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;  -- failed: no such column
SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;
PRAGMA table_info(tickets);
SELECT pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;
-- isolated test-app DB copy only
UPDATE tickets SET agent_run_json=json_set(agent_run_json,'$.tabTitle','273-closed-tab · 00000000'), updated_at='<now>' WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7';
```

### #272 Idea (session e18e4dd4)
- `SELECT * FROM tickets WHERE id='6c0db96b-8646-4942-9ab9-f72db5f9baef';`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, description, labels_json, branch_name, worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' AND description<>'' ORDER BY updated_at DESC LIMIT 1;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t272-desc.md') AS TEXT), labels_json='["ui","feature","settings"]', branch_name='t272-add-swimlane-percentage', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t272', lane_id='prd', updated_at='<now>' WHERE id='6c0db96b-8646-4942-9ab9-f72db5f9baef' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='6c0db96b-8646-4942-9ab9-f72db5f9baef';`
- Moved idea → prd (0 open questions)

### #272 PRD (session 06f036f1)
- `PRAGMA table_info(tickets);`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, lane_id, external_links_json, substr(description, -300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (270,269);`
- `SELECT lane_id, external_links_json, move_to_lane_id, full_auto FROM tickets WHERE id='6c0db96b-8646-4942-9ab9-f72db5f9baef';`
- `SELECT description FROM tickets WHERE id='6c0db96b-8646-4942-9ab9-f72db5f9baef';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), lane_id='in-development', updated_at='<now>' WHERE id='6c0db96b-8646-4942-9ab9-f72db5f9baef' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='6c0db96b-8646-4942-9ab9-f72db5f9baef';`
- `SELECT substr(description,-330) FROM tickets WHERE id='6c0db96b-8646-4942-9ab9-f72db5f9baef';`
- Moved prd → in-development (0 open questions)

### #272 In Development (session 3e752934)
- `SELECT project_path, count(*) FROM tickets GROUP BY project_path ORDER BY 2 DESC LIMIT 4;` (isolated test-app DB copy)
- `SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=272;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='6c0db96b-8646-4942-9ab9-f72db5f9baef' AND lane_id='in-development';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='6c0db96b-8646-4942-9ab9-f72db5f9baef';`
- Moved in-development → in-pr (0 open questions)

### #272 Merge Request Review (session 4c8554b2)
- `SELECT agent_run_json, lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=272;`
- `SELECT name FROM pragma_table_info('tickets') WHERE name LIKE '%pr%' OR name LIKE '%link%' OR name LIKE '%url%';`
- `SELECT pull_request_url FROM tickets WHERE id='6c0db96b-8646-4942-9ab9-f72db5f9baef';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/306', updated_at='<now>' WHERE id='6c0db96b-8646-4942-9ab9-f72db5f9baef';`
- `PRAGMA integrity_check;`

### #271 Merge Request Review (session 94d5c592)
- `SELECT agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=271;` (failed: no `pr_url` column)
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=271;`
- `PRAGMA table_info(tickets);`
- `SELECT pull_request_url FROM tickets WHERE id='c5a5b49e-2f13-43cc-a219-b208d3cd4637';` (already PR #304, no update)
- Isolated test-app DB copy: `SELECT path, quote(default_workflow_id) FROM projects WHERE path LIKE '%test-board%' OR path LIKE '%electron-app';`
- Isolated test-app DB copy: `SELECT quote(default_workflow_id) FROM projects WHERE path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';` ('default' → NULL after clicking the Default badge)
- Pre-merge ownership re-read: `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=271;`
- Post-merge: `.backup '<scratchpad>/db-backup.sqlite'`
- Post-merge: `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- Post-merge: `UPDATE tickets SET lane_id='<in-dev-env lane id>', updated_at='<now>' WHERE id='c5a5b49e-2f13-43cc-a219-b208d3cd4637' AND lane_id='in-pr';`
- Post-merge: `PRAGMA integrity_check;`

### #276 Idea (session 6007401d)
- `.schema tickets`
- `SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=276;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), branch_name='t276-multiple-instances', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t276', lane_id='prd', updated_at='<now>' WHERE id='237195e3-226c-4e14-93dc-9f69f6527518' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='237195e3-226c-4e14-93dc-9f69f6527518';`
- Moved idea → prd (0 open questions)

### #276 PRD lane (session ef0b65f0)
- `SELECT number, length(prd), substr(prd,1,80), prd_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;` (failed: no such column)
- `PRAGMA table_info(tickets);`
- `SELECT lane_id, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;`
- `SELECT lane_id, external_links_json, length(description), full_auto FROM tickets WHERE id='237195e3-226c-4e14-93dc-9f69f6527518';`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT images_json FROM tickets WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7';`
- `SELECT images_json FROM tickets WHERE id='237195e3-226c-4e14-93dc-9f69f6527518';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET images_json=json_array('<attachments>/237195e3-226c-4e14-93dc-9f69f6527518/3c9113a1-7f4d-4d99-a753-b1cf6d40fd3c/PRD-t276-multiple-instances.md'), lane_id='in-development', updated_at='2026-12-15T07:48:28.000Z' WHERE id='237195e3-226c-4e14-93dc-9f69f6527518' AND lane_id='prd';`
- `SELECT lane_id, images_json, branch_name, worktree_path FROM tickets WHERE id='237195e3-226c-4e14-93dc-9f69f6527518';`
- `PRAGMA integrity_check;`
- Attached PRD, moved prd → in-development (0 open questions)

### #276 In Development (session e34230c1)
- Scratch test DB (`pt-test-app-*` copy): `SELECT kind, path FROM user_paths WHERE path LIKE '%t276%';`
- Scratch test DB: `SELECT kind, path FROM project_paths WHERE path LIKE '%t276%';`
- Scratch test DB: `SELECT 'pp', kind, path FROM project_paths WHERE path LIKE '%t276%'; SELECT 'up', kind, path FROM user_paths WHERE path LIKE '%t276%';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 276;`
- `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `UPDATE tickets SET lane_id = 'in-pr', pull_request_url = 'https://github.com/notTag/ProjectTrackerElectronApp/pull/310', pull_request_state = 'open', branch_name = 't276-multiple-instances', updated_at = '2026-12-15T16:11:35.000Z' WHERE id = '237195e3-226c-4e14-93dc-9f69f6527518';`
- `SELECT lane_id, pull_request_url, pull_request_state FROM tickets WHERE id = '237195e3-226c-4e14-93dc-9f69f6527518';`
- `PRAGMA integrity_check;`
- Moved in-development → in-pr (0 open questions)

### #275 Idea (session 6d88b75a)
- `SELECT * FROM tickets WHERE id='3094b061-bd4b-4dc0-a6a6-676779b093c1';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, substr(description,1,1500), branch_name, worktree_path, labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;` (format reference)
- `SELECT substr(description,1500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t275-desc.md') AS TEXT), branch_name='t275-bug-go-to', worktree_path='<repo>/.worktrees/t275', labels_json='["bug","agents","ui"]', updated_at='<now>' WHERE id='3094b061-bd4b-4dc0-a6a6-676779b093c1' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='3094b061-bd4b-4dc0-a6a6-676779b093c1' AND lane_id='idea';`
- `PRAGMA integrity_check;`

### #275 PRD (session a9657506)
- `SELECT id, lane_id, title, length(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=275;`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, substr(description, instr(description,'PRD')-80, 300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND description LIKE '%docs/prd/%' ORDER BY updated_at DESC LIMIT 2;` (format reference)
- `SELECT substr(description, instr(description,'docs/prd/')-60, 160) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;`
- `SELECT substr(description, instr(description,'prd/')-200, 320) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;`
- `SELECT substr(description,1,250) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/prd-append.md') AS TEXT), updated_at='<now>' WHERE id='3094b061-bd4b-4dc0-a6a6-676779b093c1' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='3094b061-bd4b-4dc0-a6a6-676779b093c1' AND lane_id='prd';`
- `PRAGMA integrity_check;`

### #275 In Development (session 4177cbad)
- `SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=275;`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='3094b061-bd4b-4dc0-a6a6-676779b093c1' AND lane_id='in-development';`
- `PRAGMA integrity_check;`

### #274 Idea lane (session fc3a1e72)
- `SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=274;`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, description, labels_json, branch_name, worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (262,273);` (format reference)
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t274-desc.md') AS TEXT), labels_json='["agents","feature","terminal"]', branch_name='t274-ticket-agents-orchestrator', worktree_path='<repo>/.worktrees/t274', updated_at='2026-12-15T07:47:22.000Z' WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e' AND lane_id='idea';`
- `UPDATE tickets SET lane_id='prd', updated_at='2026-12-15T07:47:22.000Z' WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e' AND lane_id='idea';`
- `SELECT lane_id, labels_json, branch_name, length(description) FROM tickets WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e';`
- `PRAGMA integrity_check;`

### #274 PRD lane (session 99c72c3a)
```sql
PRAGMA table_info(tickets);
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY updated_at DESC LIMIT 2;
SELECT lane_id, external_links_json FROM tickets WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e';
SELECT external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=273;
SELECT images_json FROM tickets WHERE id='869fe9f5-b5b5-432f-a4a9-6675d60e76a7';
SELECT images_json, agent_run_json IS NOT NULL, worktree_path, branch_name FROM tickets WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET images_json=json_array('<attachments>/4003c788-8ccd-4ad8-8f77-2de2c2de865e/197a0d8c-14e5-4448-849f-2a766e55b660/PRD-t274-ghostty-agent-windows.md'), lane_id='in-development', updated_at='2026-12-15T07:48:50.000Z' WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e' AND lane_id='prd';
SELECT lane_id, images_json, branch_name, worktree_path FROM tickets WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e';
PRAGMA integrity_check;
```
- Attached PRD, moved prd → in-development (0 open questions)

### #274 In Development lane (session b5a2ece1)
```sql
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=274;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', updated_at='2026-12-15T07:55:13.000Z' WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e' AND lane_id='in-development';
SELECT lane_id FROM tickets WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e';
PRAGMA integrity_check;
```
- Moved in-development → in-pr (Merge Request Review), PR #308

### #274 Merge Request Review lane (session cfe12367)
```sql
SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=274;
PRAGMA table_info(tickets);
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT pull_request_url FROM tickets WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/308', updated_at='2026-12-15T08:00:00.000Z' WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e';
PRAGMA integrity_check;
```

### #277 Idea (session 97454fbe)
- `SELECT * FROM tickets WHERE id='903d44a8-4d2b-4abb-84de-e26ee0316bfc';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, labels_json, substr(description,1,300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' AND labels_json<>'' LIMIT 2;`
- `SELECT labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json<>'' ORDER BY updated_at DESC LIMIT 3;`
- `SELECT number, worktree_path, branch_name FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (275,276);`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t277-description.md') AS TEXT), labels_json='["bug","agents","git"]', branch_name='t277-bug-an-error', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t277', lane_id='prd', updated_at='<now>' WHERE id='903d44a8-4d2b-4abb-84de-e26ee0316bfc' AND lane_id='idea';`
- `SELECT lane_id, branch_name, worktree_path, labels_json, typeof(description), length(description) FROM tickets WHERE id='903d44a8-4d2b-4abb-84de-e26ee0316bfc';`
- `PRAGMA integrity_check;`

### #277 Product Requirements Document (session e888d229)
- `PRAGMA table_info(tickets);`
- `SELECT id, lane_id, title, length(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=277;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, substr(external_links_json,1,200), instr(description,'docs/prd') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY updated_at DESC LIMIT 2;`
- `SELECT number, external_links_json, substr(description, instr(description,'PRD')-40, 200) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (272,273);`
- `SELECT number, instr(description,'docs/prd/'), substr(description, instr(description,'docs/prd/')-80, 160), substr(description,1,80) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (272,273);`
- `SELECT lane_id FROM tickets WHERE id='903d44a8-4d2b-4abb-84de-e26ee0316bfc';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t277-desc.md') AS TEXT), branch_name='t277-bug-an-error', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t277', updated_at='<now>' WHERE id='903d44a8-4d2b-4abb-84de-e26ee0316bfc' AND lane_id='prd';`
- `SELECT changes(); SELECT typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='903d44a8-4d2b-4abb-84de-e26ee0316bfc';`
- `PRAGMA integrity_check;`
- `UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='903d44a8-4d2b-4abb-84de-e26ee0316bfc' AND lane_id='prd';`
- `SELECT lane_id FROM tickets WHERE id='903d44a8-4d2b-4abb-84de-e26ee0316bfc';`
- `PRAGMA integrity_check;`
- Moved prd → in-development (0 open questions)

### #277 In Development (session 30a1a544)
- `SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 277;`
- `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='903d44a8-4d2b-4abb-84de-e26ee0316bfc' AND lane_id='in-development'; SELECT changes();`
- `SELECT lane_id FROM tickets WHERE id='903d44a8-4d2b-4abb-84de-e26ee0316bfc';`
- `PRAGMA integrity_check;`
- Moved in-development → in-pr (0 open questions)

### #277 Merge Request Review (session ae93149e)
- `SELECT agent_run_json FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 277;`
- `PRAGMA table_info(tickets);`
- `SELECT pull_request_url, lane_id FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 277;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/309', updated_at='<now>' WHERE id='903d44a8-4d2b-4abb-84de-e26ee0316bfc'; SELECT changes();`
- `PRAGMA integrity_check;`
- `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- Pre-merge: `SELECT agent_run_json FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 277;`
- Post-merge: `UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='903d44a8-4d2b-4abb-84de-e26ee0316bfc' AND lane_id='in-pr'; SELECT changes();`
- Post-merge: `PRAGMA integrity_check;`

### #274 Post-merge (session cfe12367)
```sql
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=274;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-dev', updated_at='2026-12-15T08:04:07.000Z' WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e' AND lane_id='in-pr';
SELECT lane_id FROM tickets WHERE id='4003c788-8ccd-4ad8-8f77-2de2c2de865e';
PRAGMA integrity_check;
```
- Moved in-pr → in-dev (In Dev Env) after PR #308 merged

### #276 Merge Request Review (session 3dcd91e6)
- `SELECT agent_run_json, github_pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=276;` (failed: no such column)
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=276;`
- `PRAGMA table_info(tickets);`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT pull_request_url FROM tickets WHERE id='237195e3-226c-4e14-93dc-9f69f6527518';`
- Scratch test DB (`pt-test-app-*` copy): `SELECT title, description FROM tickets WHERE id='c5b7d45b-6c91-4921-97e0-8cdaf59aa764';`

### #275 Merge Request Review (session e6075e0c)
- `SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=275;` (ownership check, start)
- `PRAGMA table_info(tickets);`
- `SELECT pull_request_url, pull_request_state FROM tickets WHERE id='3094b061-bd4b-4dc0-a6a6-676779b093c1';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/311', updated_at='<now>' WHERE id='3094b061-bd4b-4dc0-a6a6-676779b093c1';`
- `PRAGMA integrity_check;`
- `SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt'), lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=275;` (ownership check, pre-merge)
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='3094b061-bd4b-4dc0-a6a6-676779b093c1' AND lane_id='in-pr';`
- `PRAGMA integrity_check;`
- Moved in-pr → in-dev (In Dev Env) after PR #311 merged

### #280 Idea (session 2572c914)
- `SELECT * FROM tickets WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `SELECT lane_id FROM tickets WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4';`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), branch_name='t280-hovering-over-a', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t280', lane_id='prd', updated_at='<now>' WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4' AND lane_id='idea';`
- `SELECT lane_id, branch_name, worktree_path, length(description) FROM tickets WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4';`
- `PRAGMA integrity_check;`
- Moved idea → prd (Product Requirements Document)

### #280 Product Requirements Document (session 5c7b8074)
- `SELECT lane_id, length(description), substr(description,1,300) FROM tickets WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4';`
- `PRAGMA table_info(tickets);`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT branch_name, worktree_path, move_to_lane_id, move_on_complete FROM tickets WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4' AND lane_id='prd';`
- `SELECT lane_id, branch_name, worktree_path FROM tickets WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4';`
- `PRAGMA integrity_check;`
- Moved prd → in-development (In Development); PRD already in description + `docs/prd/t280-ticket-hover-grow-container.md`

### #280 In Development (session 5e0ab7e0)
- `SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 280;`
- `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4' AND lane_id='in-development';`
- `SELECT lane_id FROM tickets WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4';`
- `PRAGMA integrity_check;`
- Moved in-development → in-pr (Merge Request Review)

### #280 Merge Request Review (session 46eb4ef6)
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=280;`
- `PRAGMA table_info(tickets);`
- `SELECT id, pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=280;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/313', updated_at='<now>' WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4';`
- `SELECT pull_request_url FROM tickets WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4';`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=280;` (pre-merge ownership re-check)
- `UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4' AND lane_id='in-pr';`
- `SELECT lane_id FROM tickets WHERE id='f3cbf9d4-939a-47c7-af57-0872d26d3bb4';`
- `PRAGMA integrity_check;`
- Moved in-pr → in-dev (In Dev Env) after PR #313 merged

### #279 Idea (session db6045a5)
- `SELECT * FROM tickets WHERE id='59346a8e-21cb-45bb-9a59-41cbd23c3e7f';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, labels_json, branch_name, worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json IS NOT NULL AND labels_json<>'' ORDER BY number DESC LIMIT 3;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t279-desc.md') AS TEXT), labels_json='["feature","ui","workflows"]', branch_name='t279-the-default-dashboard', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t279', lane_id='prd', updated_at='<now>' WHERE id='59346a8e-21cb-45bb-9a59-41cbd23c3e7f' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, labels_json, branch_name, worktree_path, length(description) FROM tickets WHERE id='59346a8e-21cb-45bb-9a59-41cbd23c3e7f';`
- Moved idea → prd (Product Requirements Document)

### #279 Product Requirements Document (session 7a5cf309)
- `SELECT id, lane_id, length(description), substr(description,1,300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=279;`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT name FROM pragma_table_info('tickets');`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='59346a8e-21cb-45bb-9a59-41cbd23c3e7f' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, branch_name, worktree_path FROM tickets WHERE id='59346a8e-21cb-45bb-9a59-41cbd23c3e7f';`
- Moved prd → in-development (In Development)

### #279 In Development (session f1714cd9)
- `SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=279;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='59346a8e-21cb-45bb-9a59-41cbd23c3e7f' AND lane_id='in-development';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='59346a8e-21cb-45bb-9a59-41cbd23c3e7f';`
- Moved in-development → in-pr (Merge Request Review)

### #279 Merge Request Review (session 42530bed)
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=279;`
- `PRAGMA table_info(tickets);`
- `SELECT pull_request_url FROM tickets WHERE id='59346a8e-21cb-45bb-9a59-41cbd23c3e7f';`
- Isolated test-app copy only: `UPDATE tickets SET agent_run_json=NULL WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND agent_run_json LIKE '%"status":"running"%';` (unlocks the workflow picker for the screenshot)
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/312', updated_at='<now>' WHERE id='59346a8e-21cb-45bb-9a59-41cbd23c3e7f';`
- `PRAGMA integrity_check;`
- `SELECT pull_request_url, lane_id FROM tickets WHERE id='59346a8e-21cb-45bb-9a59-41cbd23c3e7f';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='59346a8e-21cb-45bb-9a59-41cbd23c3e7f' AND lane_id='in-pr';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='59346a8e-21cb-45bb-9a59-41cbd23c3e7f';`
- Moved in-pr → in-dev (In Dev Env) after PR #312 merged

### #281 Idea (session 64883778)
- `PRAGMA table_info(tickets);`
- `SELECT * FROM tickets WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, length(description), labels_json, checklist_json, branch_name, worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' ORDER BY updated_at DESC LIMIT 3;`
- `SELECT description FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' ORDER BY updated_at DESC LIMIT 1;`
- `SELECT number, lane_id, labels_json, branch_name, worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number BETWEEN 275 AND 280;`
- `SELECT description FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=280;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t281-desc.md') AS TEXT), labels_json='["feature","agents"]', branch_name='t281-allow-a-running', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t281', updated_at='<now>' WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, labels_json, branch_name, worktree_path, length(description), typeof(description) FROM tickets WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`
- Moved idea → prd (Product Requirements Document)

### #281 Product Requirements Document (session 2b65d63b)
- `PRAGMA table_info(tickets);`
- `SELECT lane_id, move_to_lane_id, branch_name, worktree_path FROM tickets WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`
- `SELECT number, external_links_json, substr(description, -400) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=280;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `SELECT description FROM tickets WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t281-desc.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4' AND lane_id='prd';`
- `UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id, typeof(description), substr(description,-160) FROM tickets WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`
- Moved prd (Product Requirements Document) → 85cbe823… (Design)

### #281 Design (session a119718b)
- `.tables`
- `SELECT sql FROM sqlite_master WHERE name LIKE '%attach%' OR name LIKE '%image%' OR name='tickets';`
- `SELECT number, substr(images_json,1,600) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json IS NOT NULL AND images_json!='[]' ORDER BY updated_at DESC LIMIT 3;`
- `SELECT lane_id, images_json FROM tickets WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`
- `SELECT lane_id, move_to_lane_id, images_json FROM tickets WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`
- `SELECT id, name, position FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET images_json=CAST(readfile('<scratchpad>/images.json') AS TEXT), updated_at='<now>' WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';` (attaches "Design 1.png", Stitch screen `5e53456b3fe64412af00dbb4e089cce6`)
- `PRAGMA integrity_check;`
- `SELECT typeof(images_json), images_json FROM tickets WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`
- `UPDATE tickets SET move_to_lane_id='in-development', lane_id='in-development', updated_at='<now>' WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id FROM tickets WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`
- Moved 85cbe823… (Design) → in-development (In Development)

### #287 Idea (session f3056134)
- `SELECT * FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54' AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t287-desc.md') AS TEXT), branch_name='t287-full-auto-swimlane', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t287', updated_at='<now>' WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, branch_name, worktree_path, typeof(description), length(description) FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='afae218d-906b-4216-aef8-0a7932774e54' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- Moved idea → prd (Product Requirements Document)

### #287 Product Requirements Document (session 7268d8e9)
- `SELECT id, lane_id, title, move_to_lane_id FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- `SELECT number, substr(external_links_json,1,300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY updated_at DESC LIMIT 2;`
- `SELECT external_links_json FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- `SELECT substr(description, length(description)-400) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=280;`
- `SELECT description FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t287-desc.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='afae218d-906b-4216-aef8-0a7932774e54' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id, typeof(description), length(description) FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- `UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='afae218d-906b-4216-aef8-0a7932774e54' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- Moved prd → Design (85cbe823-60ff-4ab2-9268-6e025800da00)

### #287 Design (session 96db87b9)
- `SELECT lane_id, images_json FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- `SELECT substr(images_json,1,400) FROM tickets WHERE id='8afca225-1fc9-4c89-9fc2-49b7a1b0023b';` (attachment path pattern for "Design N")
- Blocked: Stitch generation (project 11619235795664756494) produced no screen after 2 attempts, so no screenshot was attached and the ticket was not moved
- Stitch blocked → user said design it in-house: HTML mock on the app's real CSS (`src/styles/index.css`), rendered with headless Chrome
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT lane_id, move_to_lane_id, images_json FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET images_json=CAST(readfile('<scratchpad>/images.json') AS TEXT), updated_at='<now>' WHERE id='afae218d-906b-4216-aef8-0a7932774e54' AND (images_json IS NULL OR images_json IN ('','[]'));` -- Design 1
- `PRAGMA integrity_check;`
- `SELECT typeof(images_json), images_json FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-development', move_to_lane_id=NULL, updated_at='<now>' WHERE id='afae218d-906b-4216-aef8-0a7932774e54' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';` (move_to_lane_id pointed at Design itself; cleared so the lane default applies)
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- Moved Design → in-development (In Development)

### #287 In Development lane
- `SELECT lane_id, move_to_lane_id FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- Local test: `bun run test-app --ticket afae218d-906b-4216-aef8-0a7932774e54` (isolated DB copy; toggled Full auto on a lane + a ticket there only)
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='afae218d-906b-4216-aef8-0a7932774e54' AND lane_id='in-development';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- Moved in-development (In Development) → in-pr (Merge Request Review)

### #285 Idea (session a752b3fd)
- `SELECT * FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT name, origin_project_path, updated_at FROM workflow_store;`
- `SELECT project_path, name, store_entry_id FROM workflows WHERE store_entry_id IS NOT NULL AND store_entry_id <> '';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t285-desc.md') AS TEXT), branch_name='t285-workflow-modal-updates', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t285', labels_json='["workflows","ui"]', updated_at='<now>' WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, branch_name, worktree_path, labels_json, typeof(description), length(description) FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- `SELECT labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json<>'' LIMIT 3;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- Moved idea → prd (Product Requirements Document)

### #285 Product Requirements Document (session fb5645c9)
- `PRAGMA table_info(tickets);`
- `SELECT number, substr(attachments_json,1,300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND attachments_json LIKE '%PRD%' ORDER BY updated_at DESC LIMIT 2;` (failed: no such column)
- `SELECT number, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY updated_at DESC LIMIT 2;`
- `SELECT lane_id, move_to_lane_id, external_links_json FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- `SELECT number, lane_id, substr(external_links_json,1,200), instr(description,'docs/prd') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (279,280);`
- `SELECT substr(description, 1000, 250) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=280;`
- `SELECT description FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';` (x2)
- `SELECT id, name FROM swim_lanes WHERE id='85cbe823-60ff-4ab2-9268-6e025800da00';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `BEGIN; UPDATE tickets SET description=CAST(readfile('<scratchpad>/t285-desc.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7' AND lane_id='prd'; COMMIT;`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id, typeof(description), substr(description, -120) FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- Moved prd (Product Requirements Document) → Design

### #285 Design (session de361d0c)
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT move_to_lane_id, next_lane_rules_json FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- `PRAGMA table_info(tickets);`
- `SELECT number, substr(images_json,1,400) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%Design%' ORDER BY updated_at DESC LIMIT 2;`
- `SELECT lane_id, substr(images_json,1,300) FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- `SELECT typeof(images_json), quote(images_json), lane_id FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET images_json=CAST(readfile('<scratchpad>/images.json') AS TEXT), updated_at='<now>' WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';` (Design 1, Design 2)
- `PRAGMA integrity_check;`
- `SELECT typeof(images_json), images_json FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- Moved Design → in-development (In Development)

### #285 In Development (session 522b00e8)
- `bun run test-app`: `.backup` of the live DB into a scratch copy (read-only on the live DB); its own scan-dir and ticket SELECT/UPDATEs ran on the scratch copy only
- Scratch copy (isolated app run): `SELECT path, active_workflow_id FROM projects WHERE path LIKE '%electron-app' OR path LIKE '%syzr%' OR path LIKE '%test-board%';`
- Scratch copy: `SELECT name, origin_project_path FROM workflow_store;`
- Scratch copy: `SELECT path FROM projects WHERE path LIKE '%pt-test-app%';`, then `SELECT path, active_workflow_id …` for the throwaway boards
- Scratch copy: `SELECT count(*) FROM swim_lanes WHERE project_path='<test-board>';`, `SELECT active_workflow_id FROM projects WHERE path='<test-board>';`, `SELECT name FROM workflows WHERE project_path='<test-board>';`, `SELECT lane_id FROM tickets WHERE project_path='<test-board>';`
- Scratch copy: `SELECT name, origin_project_path, updated_at FROM workflow_store;`
- `SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=285;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7' AND lane_id='in-development';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- Moved in-development (In Development) → in-pr (Merge Request Review)


### #282 Idea (session 8048c279)
- `PRAGMA table_info(tickets);`
- `SELECT * FROM tickets WHERE id='a8041736-c06f-475e-bf93-cc585f497157';`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, labels_json, substr(description,1,1800) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id IN ('prd','85cbe823-60ff-4ab2-9268-6e025800da00') ORDER BY updated_at DESC LIMIT 1;`
- `SELECT number, lane_id, labels_json, branch_name, worktree_path, description FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=280;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), labels_json='["feature","board","dashboard","accessibility"]', branch_name='t282-enable-arrow-keys', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t282', updated_at='<now>' WHERE id='a8041736-c06f-475e-bf93-cc585f497157' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, labels_json, branch_name, worktree_path, typeof(description) FROM tickets WHERE id='a8041736-c06f-475e-bf93-cc585f497157';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='a8041736-c06f-475e-bf93-cc585f497157' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='a8041736-c06f-475e-bf93-cc585f497157';`
- Moved idea → prd (Product Requirements Document)

### #282 PRD (session 4eed7944)
- `SELECT lane_id, move_to_lane_id, length(description), substr(description,1,200) FROM tickets WHERE id='a8041736-c06f-475e-bf93-cc585f497157';`
- `SELECT branch_name, worktree_path FROM tickets WHERE id='a8041736-c06f-475e-bf93-cc585f497157';`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `BEGIN; UPDATE tickets SET description=replace(description,'Next lane after PRD: In Development (no Design needed)','Next lane after PRD: Design (...)'), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='a8041736-c06f-475e-bf93-cc585f497157' AND lane_id='prd'; UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='a8041736-c06f-475e-bf93-cc585f497157' AND lane_id='prd'; COMMIT;`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id, instr(description,'Next lane after PRD: Design')>0 FROM tickets WHERE id='a8041736-c06f-475e-bf93-cc585f497157';`
- Moved prd → Design (Next Lane rule 1: UX component)

## 2026-12-17 — Ticket #282 Design lane (session 3541484b)
```sql
SELECT id, lane_id, title, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=282;
SELECT number, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%Design %' ORDER BY number DESC LIMIT 1;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET images_json = CAST(readfile('<scratchpad>/images.json') AS TEXT), updated_at = '2026-12-18T01:44:27.000Z' WHERE id = 'a8041736-c06f-475e-bf93-cc585f497157' AND (images_json IS NULL OR images_json IN ('','[]'));  -- Design 1 (board focus), Design 2 (dashboard focus)
SELECT lane_id, typeof(images_json), images_json FROM tickets WHERE id='a8041736-c06f-475e-bf93-cc585f497157';
PRAGMA integrity_check;
UPDATE tickets SET lane_id = 'in-development', updated_at = '<now>' WHERE id = 'a8041736-c06f-475e-bf93-cc585f497157' AND lane_id = '85cbe823-60ff-4ab2-9268-6e025800da00';  -- Design → In Development
SELECT lane_id FROM tickets WHERE id='a8041736-c06f-475e-bf93-cc585f497157';
PRAGMA integrity_check;
```

## 2026-12-17 — Ticket #282 In Development lane (session 838fa9c7)
```sql
SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=282;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id = 'in-pr', pull_request_url = 'https://github.com/notTag/ProjectTrackerElectronApp/pull/318', updated_at = '<now>' WHERE id = 'a8041736-c06f-475e-bf93-cc585f497157' AND lane_id = 'in-development';  -- In Development → Merge Request Review
SELECT lane_id, pull_request_url FROM tickets WHERE id='a8041736-c06f-475e-bf93-cc585f497157';
PRAGMA integrity_check;
```
### #290 Idea (session a014780a)
- `SELECT * FROM tickets WHERE id='044b963a-0498-464c-a780-5bd247ca3adf';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number,description,labels_json,checklist_json,branch_name,worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' ORDER BY updated_at DESC LIMIT 1;` (format reference)
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t290-description.md') AS TEXT), labels_json='["bug","auto-run","ui"]', branch_name='t290-bug-the-app', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t290', lane_id='prd', updated_at='<now>' WHERE id='044b963a-0498-464c-a780-5bd247ca3adf' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, branch_name, worktree_path, labels_json, length(description), typeof(description) FROM tickets WHERE id='044b963a-0498-464c-a780-5bd247ca3adf';`
- Moved idea → prd (Product Requirements Document)

### #290 Product Requirements Document (session b5064383)
- `SELECT id, lane_id, move_to_lane_id, length(description), attachments_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=290;` (failed: no attachments_json column)
- `.schema tickets`
- `SELECT number, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY updated_at DESC LIMIT 2;`
- `SELECT lane_id, move_to_lane_id, external_links_json FROM tickets WHERE id='044b963a-0498-464c-a780-5bd247ca3adf';`
- `SELECT number, lane_id, substr(description, instr(description,'PRD')-80, 240) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (280,279);` (PRD-link convention)
- `SELECT description FROM tickets WHERE id='044b963a-0498-464c-a780-5bd247ca3adf';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc-new.md') AS TEXT), move_to_lane_id='in-development', updated_at=<now> WHERE id='044b963a-0498-464c-a780-5bd247ca3adf' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id, typeof(description), substr(description,1,40) FROM tickets WHERE id='044b963a-0498-464c-a780-5bd247ca3adf';`
- `SELECT id FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='in-development';`
- `UPDATE tickets SET lane_id='in-development', updated_at=<now> WHERE id='044b963a-0498-464c-a780-5bd247ca3adf' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='044b963a-0498-464c-a780-5bd247ca3adf';`
- Moved prd → in-development (In Development)

### #290 In Development (session d2233923)
- Isolated test DB copy only: `UPDATE tickets SET agent_run_json = json_set(coalesce(agent_run_json,'{}'),'$.output','x') WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=290;` (simulated outside write for the refresh probe)
- `SELECT id, lane_id, move_to_lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=290;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT status, pull_request_url, pull_request_state FROM tickets WHERE id='044b963a-0498-464c-a780-5bd247ca3adf';` (failed: no status column)
- `SELECT group_concat(name, ',') FROM pragma_table_info('tickets');`
- `SELECT DISTINCT pull_request_state FROM tickets WHERE pull_request_state IS NOT NULL LIMIT 5;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/317', pull_request_state='open', updated_at=<now> WHERE id='044b963a-0498-464c-a780-5bd247ca3adf' AND lane_id='in-development';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id, pull_request_url, pull_request_state FROM tickets WHERE id='044b963a-0498-464c-a780-5bd247ca3adf';`
- Moved in-development → in-pr (Merge Request Review)

### #290 Merge Request Review (session c74109ec)
- `SELECT id, lane_id, github_pr_url, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=290;` (failed: no github_pr_url column)
- `PRAGMA table_info(tickets);`
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=290;` (ownership baseline, re-read before merge)
- `SELECT pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=290;` (already set to PR #317)
- Isolated test DB copy only: `SELECT path FROM projects LIMIT 5;`, `SELECT path FROM projects WHERE path LIKE '%pt-test-app%';`, `SELECT kind, path FROM user_paths;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-dev', pull_request_state='merged', pull_request_merged_at=<now>, updated_at=<now> WHERE id='044b963a-0498-464c-a780-5bd247ca3adf' AND lane_id='in-pr';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, pull_request_state FROM tickets WHERE id='044b963a-0498-464c-a780-5bd247ca3adf';`
- Moved in-pr → in-dev (In Dev Env) after PR #317 merged
### #289 Idea (session dedd9dc1)
- `SELECT * FROM tickets WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number,lane_id,labels_json,checklist_json,branch_name,worktree_path,substr(description,1,1500) d FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=280;` (format reference)
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t289-desc.md') AS TEXT), labels_json='["bug","board"]', branch_name='t289-right-clicking-a', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t289', updated_at='<now>' WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, labels_json, branch_name, worktree_path, length(description), typeof(description) FROM tickets WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';`
- Moved idea → prd (Product Requirements Document)

### #289 Product Requirements Document (session 3da4db31)
- `SELECT lane_id, move_to_lane_id, length(description), substr(description,1,200) FROM tickets WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';`
- `PRAGMA table_info(tickets);`
- `SELECT number, external_links_json, substr(description, instr(description,'docs/prd')-60, 160) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND description LIKE '%docs/prd/%' ORDER BY updated_at DESC LIMIT 2;` (PRD link format reference)
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT description FROM tickets WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t289-desc.md') AS TEXT), updated_at='<now>' WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e' AND lane_id='prd';` (appends `PRD: docs/prd/t289-context-menu-closes-on-resize.md`)
- `UPDATE tickets SET move_to_lane_id='in-development', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id, typeof(description), length(description) FROM tickets WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';`
- `UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';`
- Moved prd → in-development (In Development)

### #289 In Development (session 2b08da6f)
- `SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=289;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e' AND lane_id='in-development';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';`
- `bun run test-app --ticket 5e0aa576-1f90-4073-8ecd-4c9c037f771e` ×4 — script's own `.backup` of the real DB into an isolated userData copy (read-only on the real DB)
- Moved in-development → in-pr (Merge Request Review)

### #289 Merge Request Review (session db4211f5)
- `SELECT agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=289;` (failed: no `pr_url` column)
- `SELECT name FROM pragma_table_info('tickets') WHERE name LIKE '%pr%' OR name LIKE '%link%' OR name LIKE '%github%';`
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=289;` (ownership check, start)
- `SELECT id, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=289;`
- `SELECT external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%pull%' LIMIT 1;`
- `SELECT pull_request_url FROM tickets WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/316', updated_at='<now>' WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';`
- `PRAGMA integrity_check;`
- `bun run test-app --ticket 5e0aa576-1f90-4073-8ecd-4c9c037f771e` — script's own `.backup` of the real DB into an isolated userData copy (read-only on the real DB)
- `SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';` (ownership check, pre-merge: unchanged)
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT lane_id FROM tickets WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e' AND lane_id='in-pr';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='5e0aa576-1f90-4073-8ecd-4c9c037f771e';`
- Moved in-pr → in-dev (In Dev Env) after PR #316 merged

## 2026-12-17 — Ticket #282 Merge Request Review lane (session 16cf5c0d)
```sql
SELECT agent_run_json, github_pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=282;  -- failed: no github_pr_url column
SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=282;
PRAGMA table_info(tickets);
SELECT pull_request_url FROM tickets WHERE id='a8041736-c06f-475e-bf93-cc585f497157';
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=282;  -- ownership re-check
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='a8041736-c06f-475e-bf93-cc585f497157' AND lane_id='in-pr';  -- Merge Request Review → In Dev Env after PR #318 merged
SELECT lane_id FROM tickets WHERE id='a8041736-c06f-475e-bf93-cc585f497157';
PRAGMA integrity_check;
```

### #285 Merge Request Review (session 1ccbe519)
- `SELECT agent_run_json, github_pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=285;` (failed: no such column)
- `SELECT name FROM pragma_table_info('tickets') WHERE name LIKE '%pr%' OR name LIKE '%link%';`
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=285;` (ownership check, start and pre-merge)
- `SELECT id, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=285;`
- `SELECT external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%pull%' LIMIT 1;`
- `SELECT pull_request_url, pull_request_state FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- `SELECT pull_request_state FROM tickets WHERE pull_request_state IS NOT NULL AND pull_request_state<>'' GROUP BY 1;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/319', pull_request_state='open', updated_at='<now>' WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`
- `PRAGMA integrity_check;`
- Isolated test-app DB copy: `SELECT path, active_workflow_id FROM projects WHERE path LIKE '%test-board%' OR path LIKE '%pt-test-app%';`, `SELECT count(*) FROM swim_lanes WHERE project_path LIKE '%pt-test-app%';`, `SELECT project_path,name FROM workflows WHERE project_path LIKE '%pt-test-app%';`, `SELECT path FROM projects WHERE path LIKE '%test-board%';`, `SELECT p.active_workflow_id, (SELECT group_concat(name) FROM workflows w WHERE w.project_path=p.path) FROM projects p WHERE path='<test-board>';`
- Post-merge: `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET lane_id='in-dev', pull_request_state='merged', updated_at='<now>' WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7' AND lane_id='in-pr';`, `SELECT lane_id FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';`, `PRAGMA integrity_check;` — Merge Request Review → In Dev Env after PR #319 merged

### #286 Idea (session 97adece7)
- `PRAGMA table_info(tickets);`
- `SELECT * FROM tickets WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t286-desc.md') AS TEXT), branch_name='t286-swimlane-agent-rules', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t286', labels_json='["feature","agents"]', lane_id='prd', updated_at='<now>' WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, branch_name, worktree_path, labels_json, typeof(description), length(description) FROM tickets WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb';`
- Moved idea → prd (Product Requirements Document)

### #286 Product Requirements Document (session bdbb0735)
- `PRAGMA table_info(tickets);`
- `SELECT lane_id, move_to_lane_id, length(description), substr(description,1,300) FROM tickets WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb';`
- `SELECT description FROM tickets WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb';`
- `SELECT name FROM pragma_table_info('swim_lanes');`
- `SELECT name FROM pragma_table_info('projects');`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='85cbe823-60ff-4ab2-9268-6e025800da00';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `BEGIN; UPDATE tickets SET move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb' AND lane_id='prd'; UPDATE tickets SET description=CAST(readfile('docs/prd/t286-swimlane-agent-rules.md') AS TEXT), lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb' AND lane_id='prd'; COMMIT;`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id, branch_name, worktree_path, typeof(description), length(description) FROM tickets WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb';`
- Moved prd → 85cbe823-60ff-4ab2-9268-6e025800da00 (Design); PRD in description + `docs/prd/t286-swimlane-agent-rules.md`

### #286 Design (session b3bd20ef)
- `.schema tickets`
- `.tables`
- `SELECT name FROM pragma_table_info('tickets');`
- `SELECT number, substr(images_json,1,400) FROM tickets WHERE images_json LIKE '%Design%' LIMIT 3;`
- `SELECT images_json IS NULL, lane_id FROM tickets WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- No writes: Stitch generation failed (2 timeouts, no screen), nothing attached, ticket left in Design

### #286 Design, self-designed (session b3bd20ef)
- `SELECT lane_id, images_json FROM tickets WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET images_json=CAST(readfile('<scratchpad>/images.json') AS TEXT), lane_id='in-development', updated_at='<now>' WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, typeof(images_json), images_json FROM tickets WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb';`
- Attached Design 1; moved Design → in-development (In Development)

### #286 In Development (session 90f07484)
- Isolated test-app copy (`bun run test-app`), not the live DB:
  - `SELECT global_agent_rules_json, global_orchestrator_rules_json FROM projects WHERE path LIKE '%pt-test-app-<id>/projects/test-board';`
  - `SELECT name, agent_prompt FROM swim_lanes WHERE project_path LIKE '%pt-test-app-<id>/projects/test-board' AND name IN ('Idea','PRD');`
- App code (new): `UPDATE projects SET global_agent_rules_json|global_orchestrator_rules_json = ? WHERE path = ?;` and `SELECT path, global_agent_rules_json, global_orchestrator_rules_json FROM projects WHERE (... IS NOT NULL) AND path IN (<visible>);`
- `SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 286;`
- `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id = 'in-pr', updated_at = '<now>' WHERE id = '1d59ccec-f144-47d9-9a10-dc6ec87990bb' AND lane_id = 'in-development';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id = '1d59ccec-f144-47d9-9a10-dc6ec87990bb';`
- Moved in-development → in-pr (Merge Request Review)

### #278 Idea (session 9dbc0090)
- `SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=278;`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
```sql
BEGIN;
UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.txt') AS TEXT), branch_name='t278-the-settings-on', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t278', updated_at='2026-12-15T19:48:42.000Z' WHERE id='f7b37be0-c8dc-4608-ad01-da94191b4819' AND lane_id='idea';
UPDATE tickets SET lane_id='prd', updated_at='2026-12-15T19:48:42.000Z' WHERE id='f7b37be0-c8dc-4608-ad01-da94191b4819' AND lane_id='idea';
COMMIT;
```
- `SELECT lane_id, branch_name, worktree_path, typeof(description), length(description) FROM tickets WHERE id='f7b37be0-c8dc-4608-ad01-da94191b4819';`
- `PRAGMA integrity_check;`
- Moved idea → prd (Product Requirements Document)

### #278 Product Requirements Document (session 41214b75)
- `PRAGMA table_info(tickets);`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT lane_id, branch_name, worktree_path, external_links_json, substr(description,-400) FROM tickets WHERE id='f7b37be0-c8dc-4608-ad01-da94191b4819';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-development', updated_at='2026-12-15T19:49:23.000Z' WHERE id='f7b37be0-c8dc-4608-ad01-da94191b4819' AND lane_id='prd';`
- `SELECT lane_id FROM tickets WHERE id='f7b37be0-c8dc-4608-ad01-da94191b4819';`
- `PRAGMA integrity_check;`
- PRD already present from Idea lane; no design needed. Moved prd → in-development (In Development)

### #278 In Development — dashboard settings

Live database reads from the workflow evaluations and ticket handoff, followed by the guarded move to Merge Request Review.

```sql
SELECT id, name, agent_prompt, agent_file_path FROM swim_lanes WHERE project_path = ? AND trim(agent_prompt) != '';
SELECT count(*) AS stray FROM tickets WHERE number = ? OR project_path LIKE ?;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT lane_id, branch_name, worktree_path FROM tickets WHERE id='f7b37be0-c8dc-4608-ad01-da94191b4819';
UPDATE tickets SET lane_id='in-pr', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='f7b37be0-c8dc-4608-ad01-da94191b4819' AND lane_id='in-development' AND branch_name='t278-the-settings-on' RETURNING number, lane_id;
```

### #278 Merge Request Review (session e7fa9ddb)
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=278;` (start + pre-merge ownership check)
- `PRAGMA table_info(tickets);`
- `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/320', updated_at='<now>' WHERE id='f7b37be0-c8dc-4608-ad01-da94191b4819';`, `SELECT pull_request_url, lane_id FROM tickets WHERE id='f7b37be0-c8dc-4608-ad01-da94191b4819';`, `PRAGMA integrity_check;`
- Isolated test-app DB copy (`bun run test-app`): read-only via UI
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- Post-merge: `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET lane_id='in-dev', pull_request_state='merged', updated_at='<now>' WHERE id='f7b37be0-c8dc-4608-ad01-da94191b4819' AND lane_id='in-pr';`, `SELECT lane_id FROM tickets WHERE id='f7b37be0-c8dc-4608-ad01-da94191b4819';`, `PRAGMA integrity_check;` — Merge Request Review → In Dev Env after PR #320 merged

### #286 Merge Request Review (session 635d6ecc)
- `SELECT agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=286;` — failed, no `pr_url` column
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=286;` — ownership check (start + pre-merge)
- `PRAGMA table_info(tickets);`
- `SELECT pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=286;`
- `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/321', pull_request_state='open', updated_at='<now>' WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb';`, `PRAGMA integrity_check;`
- Isolated test-app DB copy: `SELECT path, global_agent_rules_json FROM projects WHERE path LIKE '%test-board%';`, `SELECT count(*) FROM swim_lanes WHERE project_path LIKE '%test-board%';`, `SELECT global_agent_rules_json FROM projects WHERE path LIKE '%test-board%';`, `SELECT agent_prompt FROM swim_lanes WHERE project_path LIKE '%test-board%' AND name='Idea';`
- Pre-merge ownership: `SELECT json_extract(agent_run_json,'$.sessionId')||' '||json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=286;`, `SELECT json_extract(agent_run_json,'$.sessionId') FROM tickets WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb';`
- Post-merge: `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`, `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET lane_id='in-dev', pull_request_state='merged', updated_at='<now>' WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb' AND lane_id='in-pr';`, `SELECT lane_id FROM tickets WHERE id='1d59ccec-f144-47d9-9a10-dc6ec87990bb';`, `PRAGMA integrity_check;` — Merge Request Review → In Dev Env after PR #321 merged

### #287 Merge Request Review (session f755a951)
- Ownership baseline: `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=287;`
- `PRAGMA table_info(tickets);`
- `SELECT pull_request_url, lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=287;`
- Isolated test-app DB copy: `SELECT path FROM projects WHERE path LIKE '%test-board%';`, `SELECT project_path, id, name FROM swim_lanes WHERE project_path LIKE '%test-board%' LIMIT 4;` (throwaway board not registered until dashboard Scan)
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/322', pull_request_state='open', updated_at='<now>' WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- `PRAGMA integrity_check;`, `SELECT pull_request_url, pull_request_state, lane_id FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';`
- Pre-merge ownership: `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=287;`
- Post-merge: `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`, `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET lane_id='in-dev', pull_request_state='merged', updated_at='<now>' WHERE id='afae218d-906b-4216-aef8-0a7932774e54' AND lane_id='in-pr';`, `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='afae218d-906b-4216-aef8-0a7932774e54';` — Merge Request Review → In Dev Env after PR #322 merged

### #293 Idea (session d7cae994)
- `SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=293;`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t293-description.md') AS TEXT), branch_name='t293-workflow-modal-follow', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t293', lane_id='prd', updated_at='<now>' WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef' AND lane_id='idea';` — filled details, Idea → Product Requirements Document
- `PRAGMA integrity_check;`, `SELECT lane_id, branch_name, worktree_path, typeof(description), length(description) FROM tickets WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef';`

### #293 Product Requirements Document (session 4753cd5a)
- `SELECT id, lane_id, move_to_lane_id, length(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=293;`, `PRAGMA table_info(tickets);`
- `SELECT number, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY number DESC LIMIT 2;`, `SELECT external_links_json FROM tickets WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, substr(description, instr(description,'docs/prd')-80, 200) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (287,290);`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/prd-line.txt') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef' AND lane_id='prd';` — PRD + branch note attached, Next Lane = Design, Product Requirements Document → Design
- `PRAGMA integrity_check;`, `SELECT lane_id, move_to_lane_id, typeof(description), substr(description,-150) FROM tickets WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef';`

### #293 Design (session cfaaee1a)
- `SELECT number, substr(images_json,1,300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%Design%' ORDER BY updated_at DESC LIMIT 1;`, `SELECT lane_id, quote(substr(images_json,1,200)) FROM tickets WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef';`
- `SELECT number, images_json FROM tickets WHERE id='9e17b7f8-75c4-4368-ac13-b4d3ef4ee5d7';` (attachment path format)
- `SELECT lane_id, move_to_lane_id, quote(images_json) FROM tickets WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef';`, `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET images_json=CAST(readfile('<scratchpad>/images.json') AS TEXT), updated_at='<now>' WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';` (Design 1, Design 2)
- `PRAGMA integrity_check;`, `SELECT typeof(images_json), images_json FROM tickets WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';`
- `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef';`
- Stitch generate_screen_from_text timed out, then a retry reported success but saved no screen. Mockups were built as HTML from DESIGN.md tokens and rendered with headless Chrome. Moved Design → in-development (In Development)

### #293 In Development (session 93a1b187)
- Isolated test-app DB copy (`bun run test-app`, scratch userData — not the live DB): `UPDATE tickets SET lane_id = 'prd', agent_run_json = '{"at":"<now>","laneId":"idea","output":"done","status":"succeeded","succeeded":true}', pull_request_url = 'https://github.com/o/r/pull/9', pull_request_state = 'open', updated_at = '<now>' WHERE id = '<test ticket id>';`, `SELECT lane_id, pull_request_state FROM tickets WHERE id = '<test ticket id>';` — simulated an agent writing to a ticket hidden by a workflow switch
- `SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 293;`, `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id = 'in-pr', pull_request_url = 'https://github.com/notTag/ProjectTrackerElectronApp/pull/329', pull_request_state = 'open', updated_at = '<now>' WHERE id = '04bfef25-1cae-45cf-8412-883c1b8ffeef' AND lane_id = 'in-development';` — In Development → Merge Request Review (in-pr)
- `PRAGMA integrity_check;`, `SELECT lane_id, pull_request_state FROM tickets WHERE id = '04bfef25-1cae-45cf-8412-883c1b8ffeef';`

### #293 Merge Request Review (session 9e4bb5be)
- `SELECT agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=293;` — failed, no `pr_url` column
- Ownership: `SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=293;`, `PRAGMA table_info(tickets);`
- `SELECT pull_request_url FROM tickets WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef';` — PR link already set
- Isolated test-app DB copy (not the live DB): `UPDATE tickets SET lane_id='prd', pull_request_url='https://github.com/o/r/pull/9', pull_request_state='open', updated_at='<now>' WHERE id='<test ticket id>'; SELECT changes();` — agent write to a ticket hidden by a workflow switch
- Pre-merge ownership: same `json_extract` SELECT as above
- Post-merge: `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`, `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET lane_id='in-dev', pull_request_state='merged', updated_at='<now>' WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef' AND lane_id='in-pr';`, `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='04bfef25-1cae-45cf-8412-883c1b8ffeef';` — Merge Request Review → In Dev Env

### #291 Idea (session 7ec7bf6d)
- `PRAGMA table_info(tickets);`
- `SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=291;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), branch_name='t291-right-clicking-a', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t291', labels_json=CASE WHEN labels_json IS NULL OR labels_json='' THEN '["feature","ui"]' ELSE labels_json END, updated_at='<now>' WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593' AND lane_id='idea';` — Idea → Product Requirements Document
- `SELECT lane_id, branch_name, worktree_path, labels_json, length(description), typeof(description) FROM tickets WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';`, `PRAGMA integrity_check;`
- `SELECT DISTINCT labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json<>'' LIMIT 5;`

### #291 Product Requirements Document (session caa5efb4)
- `.schema tickets`
- `SELECT id, lane_id, move_to_lane_id, title, branch FROM tickets WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';` — failed, no `branch` column
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT lane_id, move_to_lane_id, external_links_json, length(description) FROM tickets WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';`
- `SELECT description FROM tickets WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `BEGIN; UPDATE tickets SET move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593' AND lane_id='prd'; UPDATE tickets SET description=CAST(readfile('docs/prd/t291-lane-context-menu.md') AS TEXT), lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593' AND lane_id='prd'; COMMIT;`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id, branch_name, worktree_path, typeof(description), length(description) FROM tickets WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';`
- Moved prd → 85cbe823-60ff-4ab2-9268-6e025800da00 (Design); PRD in description + `docs/prd/t291-lane-context-menu.md`

### #291 Design (session eb85f0a8)
- `SELECT number, substr(images_json,1,300) FROM tickets WHERE images_json LIKE '%Design 1%' LIMIT 2;`
- `SELECT lane_id, move_to_lane_id, images_json FROM tickets WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT lane_id, images_json FROM tickets WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET images_json=CAST(readfile('<scratchpad>/images.json') AS TEXT), lane_id='in-development', updated_at='<now>' WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00'; SELECT changes();`
- `PRAGMA integrity_check;`, `SELECT lane_id, typeof(images_json), images_json FROM tickets WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';`
- Attached Design 1 (Stitch screen `3.0-board-lane-context-menu`); moved Design → in-development (In Development)

### #291 In Development (session 6e06830f)
- `SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 291;`
- `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593' AND lane_id='in-development'; SELECT changes();`
- `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';`
- Test app (`bun run test-app`) ran on an isolated DB copy; no writes to the real DB from the app run
- Moved in-development (In Development) → in-pr (Merge Request Review)

### #291 Merge Request Review (session f30f6fc8)
- Ownership: `SELECT agent_run_json, github_pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=291;` — failed, no `github_pr_url` column
- `SELECT id, lane_id, agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=291;`, `PRAGMA table_info(tickets);`
- `SELECT pull_request_url, pull_request_state FROM tickets WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';`
- `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/325', updated_at='<now>' WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';`, `PRAGMA integrity_check;`
- Test app (isolated copy only): `SELECT DISTINCT project_path FROM swim_lanes WHERE id IN ('prd') OR project_path LIKE '%test-board%';`, `SELECT DISTINCT project_path FROM tickets WHERE project_path LIKE '%test-board%' LIMIT 3;`, `SELECT l.id, l.name, (SELECT count(*) FROM tickets t WHERE t.project_path=l.project_path AND t.lane_id=l.id) FROM swim_lanes l WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`, `DELETE FROM swim_lanes WHERE project_path='<test-board>' AND id='prd';` (0 rows), `DELETE FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='85cbe823-60ff-4ab2-9268-6e025800da00';` — lane vanishing while its menu is open
## 2026-12-18 — ticket #294 Idea lane (session 8aa2f033)
```sql
SELECT * FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT count(*), sum(next_lane_id IS NOT NULL AND next_lane_id<>''), sum(next_lane_rules_json IS NOT NULL AND next_lane_rules_json<>'' AND next_lane_rules_json<>'[]') FROM swim_lanes;
SELECT number, labels_json, substr(description,1,1500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id IN ('prd','85cbe823-60ff-4ab2-9268-6e025800da00') ORDER BY updated_at DESC LIMIT 1;
SELECT project_path,name,next_lane_id,next_lane_rules_json FROM swim_lanes WHERE next_lane_rules_json IS NOT NULL AND next_lane_rules_json NOT IN ('','[]');
SELECT labels_json, count(*) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json IS NOT NULL AND labels_json NOT IN ('','[]') GROUP BY labels_json ORDER BY 2 DESC LIMIT 8;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), labels_json='["feature","ui"]', branch_name='t294-swimlanes-settings-next', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t294', updated_at='<now>' WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';
PRAGMA integrity_check;
SELECT lane_id, typeof(description), length(description), labels_json, branch_name, worktree_path FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';
UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1' AND lane_id='idea';
PRAGMA integrity_check;
SELECT lane_id FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';
```

### #294 PRD (session 5016951b)
- `PRAGMA table_info(tickets);`
- `SELECT lane_id, move_to_lane_id, length(description), attachments_json FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';` (failed: no such column)
- `SELECT substr(description,-600) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=290;`, `SELECT lane_id, move_to_lane_id, typeof(description) FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';`
- `SELECT number, external_links_json, images_json, instr(description,'docs/prd') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (287,289,290);`
- `SELECT substr(description,1,300) ... number=290;`, `SELECT substr(description,instr(description,'docs/prd')-200,400) ... number=289;`
- `SELECT lane_id, move_to_lane_id, substr(description,1,80) FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id IN ('prd','85cbe823-60ff-4ab2-9268-6e025800da00','in-development');`
- `SELECT description FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `BEGIN; UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1' AND lane_id='prd'; UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1' AND lane_id='prd'; COMMIT;`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id, typeof(description), instr(description,'PRD: docs/prd/t294') FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';`
- Moved prd → Design (Next Lane rule 1: UI/UX component)

### #294 Design (session 2c95847c)
- `SELECT number, substr(images_json,1,500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%Design %' ORDER BY updated_at DESC LIMIT 2;`
- `SELECT lane_id, move_to_lane_id, images_json FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';`
- `SELECT id,name,next_lane_id FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT next_lane_rules_json FROM swim_lanes WHERE id='85cbe823-60ff-4ab2-9268-6e025800da00' AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET images_json=CAST(readfile('<scratchpad>/images.json') AS TEXT), updated_at='<now>' WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00' AND (images_json IS NULL OR images_json IN ('','[]'));` -- Design 1
- `PRAGMA integrity_check;`, `SELECT lane_id, typeof(images_json), images_json FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';`
- `UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';`
- `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';`
- Stitch generation (project 11619235795664756494) timed out with no screen; Design 1 = in-house HTML mock (`Design/t294-otherwise-row.html`) on DESIGN.md tokens, per the #286 fallback
- Moved Design → In Development

### #294 In Development (session ae50522f)
- Isolated test-app DB copy (`bun run test-app`): `SELECT name, next_lane_id FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND name='Product Requirements Document';`, `SELECT name, quote(next_lane_id), next_lane_rules_json FROM swim_lanes WHERE ... AND name='Product Requirements Document';`
- Isolated copy only: `UPDATE swim_lanes SET next_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00' WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND name='Product Requirements Document';` -- outside-write sync check for the Otherwise row
- `SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=294;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1' AND lane_id='in-development';`
- `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';`
- Moved In Development → Merge Request Review

### #294 Merge Request Review (session e473a0f9)
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=294;` -- ownership check
- `SELECT name FROM pragma_table_info('tickets') WHERE name LIKE '%pull%';`, `SELECT id, pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=294;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/324', updated_at='<now>' WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';`
- `PRAGMA integrity_check;`
- Pre-merge ownership: `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=291;`
- Post-merge: `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='in-dev';`, `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET lane_id='in-dev', pull_request_state='merged', updated_at='<now>' WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593' AND lane_id='in-pr';`, `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='7489c796-7f98-49b0-b831-99db8f3fd593';` — Merge Request Review → In Dev Env after PR #325 merged

### #284 Merge Request Review (session 4443a277)
- `SELECT agent_run_json, github_pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=284;` (failed: no such column)
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=284;` (ownership check)
- `PRAGMA table_info(tickets);`
- `SELECT pull_request_url FROM tickets WHERE id='e77b8255-e008-41e9-b842-aacb19603054';` (already set to PR #315)
- Isolated test-app DB copy: `SELECT path FROM projects WHERE path LIKE '%pt-test-app%';`, `SELECT id,name FROM swim_lanes WHERE project_path LIKE '%pt-test-app%' ORDER BY position;`, `SELECT path FROM projects WHERE path LIKE '%test-board%';`, `SELECT kind, path FROM user_paths WHERE kind='scan';`, `SELECT id,name FROM swim_lanes WHERE project_path LIKE '%test-board%';`, `SELECT id, number, lane_id FROM tickets WHERE project_path LIKE '%test-board%';`, `SELECT agent_run_json FROM tickets WHERE project_path LIKE '%test-board%';`, `SELECT json_extract(agent_run_json,'$.status'), json_extract(agent_run_json,'$.at') FROM tickets WHERE project_path LIKE '%test-board%';`

### #295 Idea (session 621ed881)
- `SELECT * FROM tickets WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.schema tickets`
- `SELECT number,title,branch_name,worktree_path,labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id IN ('prd','85cbe823-60ff-4ab2-9268-6e025800da00') ORDER BY updated_at DESC LIMIT 3;`, `SELECT description FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' ORDER BY updated_at DESC LIMIT 1;` -- format reference
- `SELECT name, agent_file_path, orchestrator_file_path FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' LIMIT 4;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t295-description.md') AS TEXT), branch_name='t295-cloning-a-workflow', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t295', labels_json='["workflow","prompts"]', updated_at='<now>' WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434' AND lane_id='idea';`
- `PRAGMA integrity_check;`, `SELECT lane_id, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434';`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434' AND lane_id='idea';`
- `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434';`
- Moved Idea → Product Requirements Document

### #295 PRD (session 37b54ae0)
- `SELECT name FROM pragma_table_info('tickets');`
- `SELECT lane_id, move_to_lane_id, worktree_path, branch FROM tickets WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434';` (failed: no such column), `SELECT lane_id, move_to_lane_id, worktree_path, branch_name, external_links_json FROM tickets WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434';`
- `SELECT number, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY updated_at DESC LIMIT 2;`
- `SELECT number, substr(external_links_json,1,300), substr(images_json,1,100) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (291,294);`, `SELECT images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=294;`
- `SELECT substr(description,instr(description,'docs/prd')-150,300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=294;` -- attach convention
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id IN ('prd','in-development');`
- `SELECT description FROM tickets WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `BEGIN; UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), move_to_lane_id='in-development', updated_at='<now>' WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434' AND lane_id='prd'; UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434' AND lane_id='prd'; COMMIT;`
- `PRAGMA integrity_check;`, `SELECT lane_id, move_to_lane_id, typeof(description), instr(description,'PRD: docs/prd/t295') FROM tickets WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434';`
- Moved Product Requirements Document → In Development (Next Lane rule 2: no UI/UX component)

### #295 In Development (session 4a8e076e)
- `.backup '<scratchpad>/db-backup.sqlite'`
- `SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 295;`
- `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `UPDATE tickets SET lane_id = 'in-pr', updated_at = '<now>' WHERE id = 'cdf02aa8-f59a-4327-b14d-5aba39653434' AND lane_id = 'in-development';`
- `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id = 'cdf02aa8-f59a-4327-b14d-5aba39653434';`
- Moved In Development → Merge Request Review
- Isolated test app (`bun run test-app`): only its scratch DB copy, via the app's own handlers (scan, lane:create, workflow:clone, workflow:activate)

### #295 Merge Request Review (session b3fdbb79)
- `SELECT agent_run_json, github_pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=295;` (failed: no such column github_pr_url)
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=295;`, `PRAGMA table_info(tickets);`
- `SELECT id, pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=295;`
- `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/326', updated_at='<now>' WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434';`, `PRAGMA integrity_check;`
- Pre-merge ownership: `SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt'), lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=295;`, `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='in-dev';`
- Post-merge: `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET lane_id='in-dev', pull_request_state='merged', updated_at='<now>' WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434' AND lane_id='in-pr';`, `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='cdf02aa8-f59a-4327-b14d-5aba39653434';` — Merge Request Review → In Dev Env after PR #326 merged
- Isolated test app (`bun run test-app`): only its scratch DB copy, via the app's own handlers (scan, lane:create, lane:read-markdown-context, workflow:clone, workflow:activate)

### #296 Idea (session 8c461ce0)
- `PRAGMA table_info(tickets);`, `SELECT * FROM tickets WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), branch_name='t296-remove-move-to', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t296', external_links_json='["https://github.com/notTag/ProjectTrackerElectronApp/pull/258"]', labels_json=COALESCE(NULLIF(labels_json,''),'["ui","cleanup"]'), updated_at='<now>' WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41' AND lane_id='idea';`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41' AND lane_id='idea';`
- `PRAGMA integrity_check;`, `SELECT lane_id, branch_name, worktree_path, typeof(description), length(description), external_links_json, labels_json FROM tickets WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';`
- `SELECT labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json NOT IN ('','[]') AND id<>'56c24dc1-5187-46d7-a4d3-548c7a939b41' LIMIT 3;` -- label format check
- Moved Idea → Product Requirements Document

### #296 Product Requirements Document (session 41eca52d)
- `SELECT id,lane_id,move_to_lane_id,length(description) FROM tickets WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT name FROM pragma_table_info('tickets');`
- `SELECT substr(description,-300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=294;` -- PRD attach convention
- `SELECT description FROM tickets WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41' AND lane_id='prd';` -- PRD link + Next Lane rule 1 (Design)
- `PRAGMA integrity_check;`, `SELECT lane_id, move_to_lane_id, typeof(description), substr(description,-120), branch_name, worktree_path FROM tickets WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';`
- `UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41' AND lane_id='prd';`
- `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';`
- Moved Product Requirements Document → Design

### #296 Design (session 47003207)
- `SELECT lane_id, move_to_lane_id, images_json FROM tickets WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';`
- `SELECT images_json FROM tickets WHERE id='aab52992-7a1e-462d-8566-3bf05f6c73e1';` -- Design attachment convention (#294)
- `SELECT id,name,next_lane_id FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT next_lane_rules_json, full_auto FROM swim_lanes WHERE id='85cbe823-60ff-4ab2-9268-6e025800da00' AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';`
- `SELECT next_lane_rules_json, full_auto FROM tickets WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET images_json=CAST(readfile('<scratchpad>/images.json') AS TEXT), updated_at='<now>' WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';` -- Design 1
- `PRAGMA integrity_check;`, `SELECT lane_id, typeof(images_json), images_json FROM tickets WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';`
- `UPDATE tickets SET lane_id='in-development', move_to_lane_id=NULL, updated_at='<now>' WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';` -- clears the PRD-lane override (pointed at Design)
- `PRAGMA integrity_check;`, `SELECT lane_id, move_to_lane_id FROM tickets WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';`
- Stitch generation (project 11619235795664756494) timed out with no screen; Design 1 = HTML mock (`Design/t296-when-its-done.html`)
- Moved Design → In Development

### #296 In Development (session dfb711f9)
- Isolated test-app copy (`bun run test-app --ticket 56c24dc1-…`), deleted after the run:
  - `PRAGMA table_info(swim_lanes);`
  - `SELECT id, name, full_auto, next_lane_id, length(agent_prompt) FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
  - `SELECT id, auto_run_json, auto_run_terminal_id, closes_ticket, waits_for_pull_request_merge FROM swim_lanes WHERE project_path='<path>' AND id IN ('in-dev','in-production');`
  - `BEGIN; INSERT INTO tickets (id, project_path, lane_id, number, title, description, created_at, updated_at, checklist_json, full_auto) VALUES ('t296-on', '<path>', 'in-dev', 9901, 'T296 FA on', '', '<now>', '<now>', '[{"text":"a","done":false}]', 1), ('t296-off', '<path>', 'in-dev', 9902, 'T296 FA off', '', '<now>', '<now>', '[{"text":"a","done":false}]', 0); COMMIT;`
  - `UPDATE swim_lanes SET agent_prompt = '', agent_file_path = '' WHERE project_path = '<path>' AND id = 'in-production';` -- no agent handoff from the test move
  - `SELECT id, lane_id, full_auto, move_on_complete FROM tickets WHERE id LIKE 't296-%';`
  - `SELECT id, lane_id, full_auto, ready_lane_id, checklist_json FROM tickets WHERE id LIKE 't296-%';` -- on: in-production, full_auto 1; off: in-dev, ready_lane_id in-dev
  - `SELECT full_auto FROM swim_lanes WHERE project_path='<path>' AND id='in-dev';`
- Live DB:
  - `SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 296;`
  - `SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
  - `.backup '<scratchpad>/db-backup.sqlite'`
  - `UPDATE tickets SET lane_id = 'in-pr', updated_at = '<now>' WHERE id = '56c24dc1-5187-46d7-a4d3-548c7a939b41' AND lane_id = 'in-development';`
  - `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id = '56c24dc1-5187-46d7-a4d3-548c7a939b41';`
- Moved In Development → Merge Request Review

### #296 Merge Request Review (session 9fc77298)
- `SELECT agent_run_json, links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=296;` (failed: no such column)
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=296;` (ownership check)
- `PRAGMA table_info(tickets);`
- `SELECT id, pull_request_url, pull_request_state, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=296;`
- Isolated test-app copy (`bun run test-app --ticket 56c24dc1-…`), deleted after the run:
  - `BEGIN; UPDATE swim_lanes SET agent_prompt='', agent_file_path='' WHERE project_path='<path>'; INSERT INTO tickets (id, project_path, lane_id, number, title, description, created_at, updated_at, checklist_json, full_auto) VALUES ('t296-on', '<path>', 'in-dev', 9901, 'T296 FA on', '', '<now>', '<now>', '[{"text":"a","done":false}]', 1), ('t296-off', '<path>', 'in-dev', 9902, 'T296 FA off', '', '<now>', '<now>', '[{"text":"a","done":false}]', 0); COMMIT;`
  - `SELECT id,name,next_lane_id,full_auto FROM swim_lanes WHERE project_path='<path>' AND id='in-dev';`
  - `SELECT id,lane_id,full_auto,ready_lane_id,checklist_json FROM tickets WHERE id LIKE 't296-%';` -- on: in-production, full_auto 1; off: in-dev, ready_lane_id in-dev
- Live DB:
  - `.backup '<scratchpad>/db-backup.sqlite'`
  - `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/327', pull_request_state='open', updated_at='<now>' WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';`
  - `PRAGMA integrity_check;`, `SELECT pull_request_url, lane_id FROM tickets WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';`
- Pre-merge ownership: `SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=296;`
- Post-merge: `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='in-dev';`, `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET lane_id='in-dev', pull_request_state='merged', updated_at='<now>' WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41' AND lane_id='in-pr';`, `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='56c24dc1-5187-46d7-a4d3-548c7a939b41';` — Merge Request Review → In Dev Env after PR #327 merged

### #281 In Development (session 7a52899b)
- Isolated test-app copy (`bun run test-app --ticket 8274c946-…`), deleted after the run:
  - test-app launch: `SELECT 'run=' || coalesce(json_extract(agent_run_json, '$.spaceId'), '') FROM tickets WHERE id = '8274c946-46c2-4e4f-a3b8-83c487203cd4';` (live DB, read-only) + its `.backup` into scratch
  - App writes via the UI store (copy only): `addTicket` ×2, `updateTicket` agentRun running ×4, kill → agentRun interrupted ×2
  - `SELECT number, json_extract(agent_run_json, '$.status') FROM tickets WHERE project_path LIKE '%pt-test-app-yhuNpI%';`
- Live DB:
  - `SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=281;`
  - `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
  - `.backup '<scratchpad>/db-backup.sqlite'`
  - `UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4' AND lane_id='in-development';`
  - `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`
- Moved In Development → Merge Request Review

### #292 Idea (session 1efa7b92)
- `SELECT * FROM tickets WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638';`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, lane_id, substr(description,1,1500), labels_json, branch_name, worktree_path FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' AND description<>'' ORDER BY updated_at DESC LIMIT 1;` — format reference
- `SELECT project_path, name, CASE ... END FROM swim_lanes WHERE coalesce(auto_run,0)<>0 OR ...;` — failed, no `auto_run` column
- `SELECT project_path, name, CASE WHEN current_agent_orchestrator_prompt LIKE '%{{project_name}}%' OR current_agent_orchestrator_prompt LIKE '%{{project_path}}%' THEN 'custom+project' ELSE 'custom-NO-project' END FROM swim_lanes WHERE coalesce(current_agent_orchestrator_prompt,'')<>'' ORDER BY 3;`
- `SELECT substr(current_agent_orchestrator_prompt,1,400), length(current_agent_orchestrator_prompt) FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='idea';`
- `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), labels_json='["agents","orchestrator"]', branch_name='t292-when-launching-any', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t292', lane_id='prd', updated_at='<now>' WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638' AND lane_id='idea';`, `SELECT changes();` — Idea → Product Requirements Document
- `SELECT lane_id, branch_name, labels_json, typeof(description) FROM tickets WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638';`, `PRAGMA integrity_check;`

### #292 Product Requirements Document (session 78c32c95)
- `SELECT lane_id, move_to_lane_id, length(description), substr(description,1,200) FROM tickets WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638';`, `PRAGMA table_info(tickets);`
- `SELECT branch_name, worktree_path FROM tickets WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638';`
- `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET move_to_lane_id='in-development', lane_id='in-development', updated_at='<now>' WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638' AND lane_id='prd';`, `SELECT changes();` — Product Requirements Document → In Development (no UI, Design skipped)
- `PRAGMA integrity_check;`, `SELECT lane_id, move_to_lane_id FROM tickets WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638';`

### #292 In Development (session afa214d0)
- `SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=292;`, `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET move_to_lane_id='in-pr', lane_id='in-pr', updated_at='<now>' WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638' AND lane_id='in-development';`, `SELECT changes();` — In Development → Merge Request Review
- `PRAGMA integrity_check;`, `SELECT lane_id, move_to_lane_id FROM tickets WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638';`

### #292 Merge Request Review (session cfc536dc)
- Ownership: `SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=292;`
- `SELECT name FROM pragma_table_info('tickets') WHERE name LIKE '%pr%' OR name LIKE '%url%';`
- `SELECT pull_request_url, pull_request_state FROM tickets WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638';`
- `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/328', updated_at='<now>' WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638';`, `SELECT changes();`, `PRAGMA integrity_check;`
- Isolated test-app copy only: `SELECT project_path, number, lane_id, title FROM tickets WHERE project_path LIKE '%pt-test-app%' OR title LIKE '%test%' ORDER BY updated_at DESC LIMIT 5;`, `SELECT id, name, coalesce(length(current_agent_orchestrator_prompt),0) FROM swim_lanes WHERE project_path LIKE '%pt-test-app%';`, `UPDATE swim_lanes SET current_agent_orchestrator_prompt='Watch {{tickets}} ({{ticket_numbers}}).' WHERE id='af61e99e-30c1-407c-a215-d9b479ab84f9';` — token-less saved prompt for the launch test
- Pre-merge ownership: `SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=292;`
- Post-merge: `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='in-dev';`, `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET lane_id='in-dev', pull_request_state='merged', updated_at='<now>' WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638' AND lane_id='in-pr';`, `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='c0730857-bb28-4eaf-8d48-fcb53db5b638';` — Merge Request Review → In Dev Env after PR #328 merged

### #288 Idea (session 75332a28)
- `SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=288;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.schema tickets`
- `SELECT number, lane_id, branch_name, worktree_path, labels_json, substr(description,1,1500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=280;` (format reference)
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), branch_name='t288-hovering-swimlane-titles', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t288', labels_json='["bug","board"]', updated_at='<now>' WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, branch_name, worktree_path, labels_json, length(description) FROM tickets WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527' AND lane_id='idea';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527';`
- Moved idea → prd (Product Requirements Document)
- `SELECT lane_id, move_to_lane_id, length(description), substr(description,1,300) FROM tickets WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527';`
- `PRAGMA table_info(tickets);` · `.tables`
- `SELECT branch_name, worktree_path, external_links_json, move_to_lane_id FROM tickets WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id IN ('in-development','prd');`
- `SELECT number, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY updated_at DESC LIMIT 2;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `BEGIN; UPDATE tickets SET move_to_lane_id='in-development', updated_at=<now> WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527' AND lane_id='prd'; UPDATE tickets SET lane_id='in-development', updated_at=<now> WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527' AND lane_id='prd'; COMMIT;`
- `PRAGMA integrity_check;` · `SELECT lane_id, move_to_lane_id FROM tickets WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527';`
- Moved prd (Product Requirements Document) → in-development (In Development)

### #288 — In Development
- `SELECT id, lane_id, move_to_lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=288;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `bun run test-app --ticket e8d7d9d4-9778-47c2-a286-f0af36153527` — `.backup` of live DB into an isolated scratch copy (read-only on the live DB); scan `user_paths` rewritten in the copy only
- `.backup '<scratchpad>/db-backup.sqlite'`
- `BEGIN; UPDATE tickets SET move_to_lane_id='in-pr', updated_at='<now>' WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527' AND lane_id='in-development'; UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527' AND lane_id='in-development'; COMMIT;`
- `PRAGMA integrity_check;` · `SELECT lane_id, move_to_lane_id FROM tickets WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527';`
- Moved in-development (In Development) → in-pr (Merge Request Review)

### #288 — Merge Request Review (session 4d27d262)
- `SELECT name FROM pragma_table_info('tickets');`
- Ownership: `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=288;` · pre-merge `SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=288;`
- `SELECT pull_request_url FROM tickets WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527';` (already set — no write)
- `bun run test-app --ticket e8d7d9d4-9778-47c2-a286-f0af36153527` — isolated `.backup` copy, read-only on the live DB
- Post-merge: `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET lane_id='in-dev', pull_request_state='merged', updated_at='<now>' WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527' AND lane_id='in-pr';`, `PRAGMA integrity_check;`, `SELECT lane_id FROM tickets WHERE id='e8d7d9d4-9778-47c2-a286-f0af36153527';` — Merge Request Review → In Dev Env after PR #323 merged

### #297 — Idea (session 13bdf6e0)
- `SELECT * FROM tickets WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, labels_json, substr(description,1,900) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' AND description<>'' ORDER BY updated_at DESC LIMIT 1;`
- `SELECT DISTINCT labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json<>'' LIMIT 8;`
- `SELECT number, labels_json, branch_name, worktree_path, substr(description,1,1200) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=288;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `BEGIN; UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), labels_json='["ui","board"]', branch_name='t297-remove-the-tooltip', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t297', updated_at='<now>' WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9' AND lane_id='idea'; UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9' AND lane_id='idea'; COMMIT;`
- `PRAGMA integrity_check;` · `SELECT lane_id, branch_name, worktree_path, labels_json, length(description) FROM tickets WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9';`
- Moved idea (Idea) → prd (Product Requirements Document)

### #297 — Product Requirements Document (session 16bc6442)
- `SELECT lane_id, move_to_lane_id, length(description) FROM tickets WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9';` (failed: typo'd column, no effect)
- `PRAGMA table_info(tickets);`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `SELECT description FROM tickets WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9';`
- `BEGIN; UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9' AND lane_id='prd'; UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9' AND lane_id='prd'; COMMIT;`
- `PRAGMA integrity_check;` · `SELECT lane_id, move_to_lane_id, branch_name, worktree_path FROM tickets WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9';`
- Moved prd (Product Requirements Document) → Design (Next Lane rule 1: UI element)

## 2026-12-18 — Ticket #297 Design lane (session ec7476db)
- Stitch generation (project 11619235795664756494) timed out, no screen after ~4 min → in-house HTML mock `Design/t297-no-resize-tooltip.html`, rendered with headless Chrome
```sql
SELECT id, lane_id, title, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=297;
SELECT substr(images_json,1,400) FROM tickets WHERE id='a8041736-c06f-475e-bf93-cc585f497157';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET images_json = CAST(readfile('<scratchpad>/images.json') AS TEXT), updated_at = '<now>' WHERE id = '7b302c9a-a4df-41e6-bd49-2270db43f5f9' AND (images_json IS NULL OR images_json IN ('','[]'));  -- Design 1
SELECT lane_id, typeof(images_json), images_json FROM tickets WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9';
PRAGMA integrity_check;
UPDATE tickets SET lane_id = 'in-development', updated_at = '<now>' WHERE id = '7b302c9a-a4df-41e6-bd49-2270db43f5f9' AND lane_id = '85cbe823-60ff-4ab2-9268-6e025800da00';  -- Design → In Development
SELECT lane_id FROM tickets WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9';
PRAGMA integrity_check;
```

## 2026-12-18 — Ticket #297 In Development lane (session 233a8a5c)
```sql
.backup '<scratchpad>/db-backup.sqlite'
SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 297;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id = 'in-pr', updated_at = '<now>' WHERE id = '7b302c9a-a4df-41e6-bd49-2270db43f5f9' AND lane_id = 'in-development';  -- In Development → Merge Request Review
SELECT lane_id FROM tickets WHERE id = '7b302c9a-a4df-41e6-bd49-2270db43f5f9';
PRAGMA integrity_check;
```

### #281 Merge Request Review (session 9e1458ae)
- Ownership: `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=281;`
- `SELECT name FROM pragma_table_info('tickets') WHERE name LIKE '%pr%' OR name LIKE '%link%';`
- `SELECT external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%pull%' LIMIT 1;`
- `SELECT pull_request_url, pull_request_state FROM tickets WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`
- `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/330', updated_at='<now>' WHERE id='8274c946-46c2-4e4f-a3b8-83c487203cd4';`, `PRAGMA integrity_check;`
- `bun run test-app --ticket 8274c946-46c2-4e4f-a3b8-83c487203cd4` — isolated `.backup` copy; app writes via the UI store on the copy only: `addTicket` ×5, `updateTicket` agentRun running ×5, kill → agentRun interrupted ×1

### #297 Merge Request Review (session a66e7d92)
- Ownership: `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=297;`
- `SELECT agent_run_json, github_pr_url FROM tickets WHERE ... number=297;` (failed: no such column, no effect) · `PRAGMA table_info(tickets);`
- `SELECT id, pull_request_url, pull_request_state FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=297;`
- `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/331', updated_at='<now>' WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9';`, `PRAGMA integrity_check;`
- `bun run test-app --ticket 7b302c9a-a4df-41e6-bd49-2270db43f5f9` — isolated `.backup` copy; lane width pref saved on the copy only by the drag test

### #254 Idea (session 63ba0165)
- `SELECT * FROM tickets WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `PRAGMA table_info(swim_lanes);`
- `SELECT count(*), group_concat(number) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='cffece34-be63-4b6f-8a1b-911363e78c72';`
- `SELECT labels_json, checklist_json, branch_name, worktree_path, substr(description,1,900) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=297;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t254-desc.md') AS TEXT), labels_json='["feature","agents","ui"]', branch_name='t254-add-a-lead', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t254', updated_at='<now>' WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, branch_name, labels_json, typeof(description), length(description) FROM tickets WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2';`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2';`
- `PRAGMA integrity_check;`

### #254 Product Requirements Document (session d823ed4d)
- `PRAGMA table_info(tickets);`
- `SELECT number, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY updated_at DESC LIMIT 2;`
- `SELECT lane_id, move_to_lane_id, worktree_path, external_links_json FROM tickets WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2';`
- `SELECT external_links_json, substr(description, -400) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=297;`
- `SELECT description FROM tickets WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id IN ('85cbe823-60ff-4ab2-9268-6e025800da00','prd');`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc2.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id, move_to_lane_id, worktree_path, branch_name, typeof(description) FROM tickets WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2';`
- `UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2' AND lane_id='prd';`
- `PRAGMA integrity_check;`
- `SELECT lane_id FROM tickets WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2';`

## 2026-12-19 — Ticket #254 Design lane (session 2bacfda1)
- Stitch generation (project 11619235795664756494) timed out, no screen created → in-house HTML mock `Design/t254-lead-orchestrator.html`, rendered with headless Chrome
```sql
SELECT lane_id, move_to_lane_id, images_json FROM tickets WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2';
SELECT substr(images_json,1,400) FROM tickets WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET images_json = CAST(readfile('<scratchpad>/images.json') AS TEXT), updated_at = '<now>' WHERE id = 'b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2' AND (images_json IS NULL OR images_json IN ('','[]'));  -- Design 1
SELECT lane_id, typeof(images_json), images_json FROM tickets WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2';
PRAGMA integrity_check;
UPDATE tickets SET lane_id = 'in-development', updated_at = '<now>' WHERE id = 'b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2' AND lane_id = '85cbe823-60ff-4ab2-9268-6e025800da00';  -- Design → In Development
SELECT lane_id FROM tickets WHERE id='b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2';
PRAGMA integrity_check;
```

## 2026-12-19 — Ticket #254 In Development (session 02044eb0)
- App code (new): `UPDATE projects SET lead_orchestrator_prompt = ? WHERE path = ?;` (setLeadOrchestratorPrompt) and `SELECT path, lead_orchestrator_prompt FROM projects WHERE lead_orchestrator_prompt IS NOT NULL AND path IN (<visible projects>);` (board load); column added via the schema migration list: `ALTER TABLE projects ADD COLUMN lead_orchestrator_prompt TEXT;`
- Generated in the Lead orchestrator prompt (agent runs it read-only): `SELECT number, id, title, lane_id, json_extract(agent_run_json, '$.status') FROM tickets WHERE project_path = '<project>';`
- Isolated test-app DB copy only (`bun run test-app`, scratch deleted after):
```sql
SELECT path FROM projects WHERE path LIKE '%test-board%';
SELECT kind, path FROM user_paths;
SELECT lead_orchestrator_prompt FROM projects WHERE path LIKE '%pt-test-app%test-board';
SELECT id, name, length(agent_prompt), auto_run_terminal_id FROM swim_lanes WHERE project_path='<test-board>' ORDER BY position;
SELECT number, lane_id, title FROM tickets WHERE project_path='<test-board>';
SELECT selected_open_in_id FROM app_settings;  -- failed: no such table
```
- Real DB, lane move (backup to scratchpad first, deleted after integrity ok):
```sql
SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 254;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id = 'in-pr', pull_request_url = 'https://github.com/notTag/ProjectTrackerElectronApp/pull/335', updated_at = '<now>' WHERE id = 'b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2' AND lane_id = 'in-development';  -- In Development → Merge Request Review
SELECT lane_id, pull_request_url FROM tickets WHERE id = 'b6473b93-bf4b-4ee4-9e2b-2f34f3e81ef2';
PRAGMA integrity_check;
```

## 2026-12-19 — Ticket #254 Merge Request Review (session 6479811f)
```sql
SELECT agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=254;  -- failed: no such column pr_url
SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=254;  -- ownership check
PRAGMA table_info(tickets);
SELECT pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=254;
```
- Isolated test-app DB copy only (`bun run test-app`, scratch deleted after):
```sql
SELECT path FROM projects WHERE path LIKE '%test-board%';
SELECT id, name, length(agent_prompt) FROM swim_lanes WHERE project_path LIKE '%test-board%' ORDER BY position;
SELECT lead_orchestrator_prompt FROM projects WHERE path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT quote(lead_orchestrator_prompt) FROM projects WHERE path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
```
## 2026-12-19 — Ticket #300 Idea lane (session 58147d92)
```sql
SELECT * FROM tickets WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937';
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json NOT IN ('','[]') AND labels_json IS NOT NULL LIMIT 3;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = CAST(readfile('<scratchpad>/t300-desc.md') AS TEXT), branch_name='t300-workflows-auto-save', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t300', labels_json='["workflows","settings","ux"]', updated_at='<now>' WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937' AND lane_id='idea';
SELECT lane_id, branch_name, worktree_path, labels_json, typeof(description) FROM tickets WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937';
PRAGMA integrity_check;
UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937' AND lane_id='idea';  -- Idea → Product Requirements Document
SELECT lane_id FROM tickets WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937';
PRAGMA integrity_check;
```

## 2026-12-19 — Ticket #300 PRD lane (session 0eae365b)
```sql
.schema tickets
SELECT name FROM sqlite_master WHERE type='table';
SELECT number, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY number DESC LIMIT 2;
SELECT external_links_json, move_to_lane_id, lane_id FROM tickets WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937';
SELECT number, substr(external_links_json,1,300), instr(description,'docs/prd') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (296,297);
SELECT substr(description,600,300) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=297;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='85cbe823-60ff-4ab2-9268-6e025800da00';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/t300-prd-suffix.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937' AND lane_id='prd';
UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937' AND lane_id='prd';  -- Product Requirements Document → Design
SELECT lane_id, move_to_lane_id, typeof(description), substr(description,-120) FROM tickets WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937';
PRAGMA integrity_check;
```

## 2026-12-19 — Ticket #300 Design lane (session ede32037)
```sql
SELECT number, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%Design %' ORDER BY number DESC LIMIT 2;
SELECT lane_id, images_json FROM tickets WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937';
SELECT id, lane_id, title, images_json, move_to_lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=300;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
PRAGMA table_info(swim_lanes);
SELECT * FROM swim_lanes WHERE id='85cbe823-60ff-4ab2-9268-6e025800da00';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET images_json = json_array('<attachments>/38fee721-8040-432e-80f3-3b9e5fa44937/5ebb2642-cfec-4b2b-a2dc-33b9328ef70a/Design 1.png'), updated_at='2026-12-20T03:24:38.000Z' WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937' AND (images_json IS NULL OR images_json IN ('','[]'));  -- Design 1
SELECT lane_id, typeof(images_json), images_json FROM tickets WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937';
PRAGMA integrity_check;
UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';  -- Design → In Development
SELECT lane_id FROM tickets WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937';
PRAGMA integrity_check;
```

## 2026-12-19 — Ticket #300 In Development lane (session 5c1c8cd8)
```sql
-- isolated test-app copy (scratch userdata), not the live DB
SELECT version FROM schema_meta;
SELECT path, active_workflow_id FROM projects WHERE path LIKE '%test-board%';
SELECT id, name FROM swim_lanes WHERE project_path = '<scratch>/projects/test-board' ORDER BY position;
SELECT id, name, length(lanes_json) FROM workflows WHERE project_path = '<scratch>/projects/test-board';
SELECT project_path, count(*) FROM swim_lanes WHERE project_path LIKE '%test-board%' GROUP BY 1;
SELECT project_path, id, name FROM workflows WHERE project_path LIKE '%test-board%';
SELECT id, name, instr(lanes_json, 'Edited') > 0 AS has_edit FROM workflows WHERE project_path LIKE '%test-board%';
SELECT name, instr(lanes_json, 'Idea Edited') > 0 FROM workflow_store WHERE origin_project_path LIKE '%test-board%';
-- live DB
SELECT id, lane_id, title FROM tickets WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number = 300;
SELECT id, name FROM swim_lanes WHERE project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT name FROM pragma_table_info('tickets') WHERE name IN ('pull_request_url','pull_request_state','worktree_path','branch_name');
SELECT pull_request_url, pull_request_state, worktree_path FROM tickets WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id = 'in-pr', pull_request_url = 'https://github.com/notTag/ProjectTrackerElectronApp/pull/334', pull_request_state = 'open', updated_at = '2026-12-20T03:36:56.000Z' WHERE id = '38fee721-8040-432e-80f3-3b9e5fa44937' AND lane_id = 'in-development';  -- In Development → Merge Request Review
SELECT lane_id, pull_request_url, pull_request_state FROM tickets WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937';
PRAGMA integrity_check;
```
### #298 Idea (session 93fa097f)
- `PRAGMA table_info(tickets);`
- `SELECT * FROM tickets WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t298-desc.md') AS TEXT), branch_name='t298-ticket-dashboard-filter', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t298', updated_at='<now>' WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';`
- `SELECT lane_id, branch_name, worktree_path, typeof(description), length(description) FROM tickets WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e' AND lane_id='idea';`  -- Idea → Product Requirements Document
- `SELECT lane_id FROM tickets WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';`
- `PRAGMA integrity_check;` (after each write)

### #298 PRD (session dd676c98)
- `SELECT id, lane_id, move_to_lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=298;` · `PRAGMA table_info(tickets);`
- `SELECT external_links_json, substr(description,-400) FROM tickets WHERE id='7b302c9a-a4df-41e6-bd49-2270db43f5f9';` (#297 PRD-link pattern)
- `SELECT external_links_json, description FROM tickets WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id IN ('85cbe823-60ff-4ab2-9268-6e025800da00','prd');`
- `SELECT description FROM tickets WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';` (to append PRD link)
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t298-desc.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e' AND lane_id='prd';`  -- Next Lane rule 1 → Design
- `SELECT lane_id, move_to_lane_id, typeof(description), substr(description,-120) FROM tickets WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';`
- `UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e' AND lane_id='prd';`  -- Product Requirements Document → Design
- `SELECT lane_id FROM tickets WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';`
- `PRAGMA integrity_check;` (after each write)

### #298 Design (session b6167e89)
- Stitch generation (project 11619235795664756494) timed out, no screen created → in-house HTML mock `Design/t298-hide-assigned-to-me.html`, rendered with headless Chrome
```sql
SELECT id, lane_id, move_to_lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=298;
PRAGMA table_info(tickets);
SELECT images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=297;  -- attachment path pattern
SELECT images_json, next_lane_rules_json, move_on_complete, full_auto FROM tickets WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET images_json = CAST(readfile('<scratchpad>/images.json') AS TEXT), updated_at = '<now>' WHERE id = '47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e' AND (images_json IS NULL OR images_json IN ('','[]'));  -- Design 1
SELECT lane_id, typeof(images_json), images_json FROM tickets WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';
PRAGMA integrity_check;
UPDATE tickets SET lane_id = 'in-development', updated_at = '<now>' WHERE id = '47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e' AND lane_id = '85cbe823-60ff-4ab2-9268-6e025800da00';  -- Design → In Development
SELECT lane_id FROM tickets WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';
PRAGMA integrity_check;
```

### #298 In Development (session 53078391)
```sql
-- isolated test-app DB copy (bun run test-app), never the live DB
.tables
SELECT name FROM pragma_table_info('board_preferences');
SELECT name FROM pragma_table_info('user_settings');
SELECT key, substr(value,1,80) FROM user_settings;
SELECT json_extract(value,'$."<board>".hiddenFilterControls'), json_extract(value,'$."<board>".knownFilterControls') FROM user_settings WHERE key='board_preferences';  -- before ([], null) and after re-show (["mine"]→ after hide, known = all ids)
SELECT json_type(value,'$."<test-board>"') FROM user_settings WHERE key='board_preferences';  -- no saved prefs
-- live DB
SELECT id, lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=298;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e' AND lane_id='in-development';  -- In Development → Merge Request Review
SELECT lane_id FROM tickets WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';
PRAGMA integrity_check;
```

### #298 Merge Request Review (session 041802fd)
```sql
-- live DB
SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=298;  -- ownership check, at start and before merge
PRAGMA table_info(tickets);
SELECT pull_request_url FROM tickets WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/333', updated_at='<now>' WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';
PRAGMA integrity_check;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='47aec0aa-1ff4-4f1d-a0b8-eac10e1c497e';  -- post-merge: Merge Request Review → In Dev Env
```
### #299 Idea (session 4ed15623)
```sql
SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=299;
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t299-desc.md') AS TEXT), branch_name='t299-escape-quotes-in', worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t299', lane_id='prd', updated_at='<now>' WHERE id='80fbe4d7-d11a-407f-9bdc-3cd4b70e1547' AND lane_id='idea';  -- Idea → Product Requirements Document
SELECT lane_id, branch_name, worktree_path, typeof(description) FROM tickets WHERE id='80fbe4d7-d11a-407f-9bdc-3cd4b70e1547';
PRAGMA integrity_check;
```

### #299 — Product Requirements Document (session e52719b1)
- `SELECT lane_id, move_to_lane_id, branch, worktree_path, substr(description,1,100) FROM tickets WHERE id='80fbe4d7-d11a-407f-9bdc-3cd4b70e1547';` (failed: no such column `branch`, no effect) · `.schema tickets` · `.tables`
- `SELECT number, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND external_links_json LIKE '%prd%' ORDER BY number DESC LIMIT 2;`
- `SELECT lane_id, move_to_lane_id, external_links_json FROM tickets WHERE id='80fbe4d7-d11a-407f-9bdc-3cd4b70e1547';`
- `SELECT number, external_links_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (297,296);`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='in-development';`
- `SELECT description FROM tickets WHERE id='80fbe4d7-d11a-407f-9bdc-3cd4b70e1547';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `BEGIN; UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), move_to_lane_id='in-development', updated_at='<now>' WHERE id='80fbe4d7-d11a-407f-9bdc-3cd4b70e1547' AND lane_id='prd'; UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='80fbe4d7-d11a-407f-9bdc-3cd4b70e1547' AND lane_id='prd'; COMMIT;`
- `PRAGMA integrity_check;` · `SELECT lane_id, move_to_lane_id, typeof(description), length(description) FROM tickets WHERE id='80fbe4d7-d11a-407f-9bdc-3cd4b70e1547';`
- Moved prd (Product Requirements Document) → in-development (In Development)

### #299 — In Development (session 141668e2)
- `SELECT id, lane_id, title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=299;`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', pull_request_url='<pr-url>', updated_at='<now>' WHERE id='80fbe4d7-d11a-407f-9bdc-3cd4b70e1547' AND lane_id='in-development';`
- `PRAGMA integrity_check;` · `SELECT lane_id, pull_request_url FROM tickets WHERE id='80fbe4d7-d11a-407f-9bdc-3cd4b70e1547';`
- Moved in-development (In Development) → in-pr (Merge Request Review)

### #299 — Merge Request Review (session 94d29cbd)
- `SELECT agent_run_json, github_pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=299;` (failed: no such column `github_pr_url`, no effect)
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=299;` · `PRAGMA table_info(tickets);`
- `SELECT pull_request_url, lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=299;`
- `SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=299;` (pre-merge ownership recheck)
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `bun run test-app --ticket 80fbe4d7-d11a-407f-9bdc-3cd4b70e1547` — isolated `.backup` copy, read-only checks
- `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='80fbe4d7-d11a-407f-9bdc-3cd4b70e1547' AND lane_id='in-pr';`, `PRAGMA integrity_check;`
- Moved in-pr (Merge Request Review) → in-dev (In Dev Env)

### #300 — Merge Request Review (session 914053c9)
- `SELECT agent_run_json, pr_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=300;` (failed: no such column `pr_url`, no effect)
- `SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=300;` · `PRAGMA table_info(tickets);`
- `SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT id, pull_request_url FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=300;` (PR link already set)
- `bun run test-app --ticket 38fee721-8040-432e-80f3-3b9e5fa44937` — isolated `.backup` copy only:
	- `SELECT id FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND name='Design';`
	- `SELECT instr(lanes_json,'Design-t300') FROM workflows WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND name='Development Workflow';` (before/after lane rename)
	- `SELECT id, store_entry_id FROM workflows WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND name='Development Workflow';`
	- `UPDATE tickets SET agent_run_json=NULL WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';` (copy only, to unblock workflow switching)
- `SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=300;` (pre-merge ownership recheck)
- `.backup '<scratchpad>/db-backup.sqlite'`, `UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='38fee721-8040-432e-80f3-3b9e5fa44937' AND lane_id='in-pr';`, `PRAGMA integrity_check;`
- Moved in-pr (Merge Request Review) → in-dev (In Dev Env)

### #301 — Idea (session 3b88d044)
- `SELECT * FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;` · `.schema tickets`
- `SELECT number, lane_id, substr(description,1,2500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND length(description)>300 ORDER BY created_at DESC LIMIT 1;` (format sample)
- `SELECT number, substr(description,1,1500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' ORDER BY updated_at DESC LIMIT 1;` (no rows)
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/t301-desc.md') AS TEXT), branch_name='t301-running-a-lane', worktree_path='<repo>/.worktrees/t301', updated_at='<now>' WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27' AND lane_id='idea';`
- `PRAGMA integrity_check;` · `SELECT lane_id, length(description), typeof(description) FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';`
- `UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27' AND lane_id='idea';` · `PRAGMA integrity_check;`
- Moved idea (Idea) → prd (Product Requirements Document)

### #301 — Product Requirements Document (session d98c66ae)
- `.schema tickets` · `.tables` · `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT number, checklist_json, images_json, external_links_json, substr(description,-900) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND description LIKE '%docs/prd/%' ORDER BY number DESC LIMIT 2;` (format sample)
- `SELECT lane_id, move_to_lane_id, move_on_complete, full_auto, branch_name, worktree_path, checklist_json, next_lane_rules_json FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';`
- `SELECT description FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';`
- `SELECT count(*) FROM (SELECT 1 AS n) WHERE n IN ();` (`:memory:` only, empty `IN ()` check)
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27' AND lane_id='prd';`
- `PRAGMA integrity_check;` · `SELECT lane_id, move_to_lane_id, length(description), typeof(description) FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';`
- `UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27' AND lane_id='prd';` · `PRAGMA integrity_check;`
- Moved prd (Product Requirements Document) → 85cbe823-60ff-4ab2-9268-6e025800da00 (Design)

### #301 — Design (session 8e8f808d)
- `SELECT lane_id, move_to_lane_id, images_json, checklist_json, next_lane_rules_json FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;` · `.schema swim_lanes`
- `SELECT number, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%Design 1%' ORDER BY number DESC LIMIT 2;` (attachment path pattern)
- `SELECT next_lane_rules_json FROM swim_lanes WHERE id='85cbe823-60ff-4ab2-9268-6e025800da00' AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';` (none)
- `SELECT next_lane_id, closes_ticket, full_auto FROM swim_lanes WHERE id='85cbe823-60ff-4ab2-9268-6e025800da00' AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';` · `SELECT lane_id, move_to_lane_id, images_json FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET images_json=CAST(readfile('<scratchpad>/images.json') AS TEXT), move_to_lane_id=NULL, updated_at='<now>' WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00' AND (images_json IS NULL OR images_json IN ('','[]'));` -- Design 1; move_to_lane_id pointed at Design itself, cleared so the lane default applies
- `SELECT changes();` · `PRAGMA integrity_check;` · `SELECT lane_id, move_to_lane_id, typeof(images_json), images_json FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';`
- `UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';` · `SELECT changes();` · `PRAGMA integrity_check;` · `SELECT lane_id FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';`
- Moved 85cbe823… (Design) → in-development (In Development)

### #301 — In Development (session 17732f42)
- Isolated test-app DB copy only: `.tables` · `.schema agents|swim_lanes|user_settings` · `SELECT path,kind FROM user_paths;` · `SELECT path FROM projects;` · `SELECT key, substr(value,1,150) FROM user_settings;` · `SELECT path FROM projects WHERE path LIKE '%test-board%';`
- `SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;`
- `SELECT lane_id, move_to_lane_id, move_on_complete, full_auto, next_lane_rules_json, checklist_json, pull_request_url FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';`
- `SELECT next_lane_id, next_lane_rules_json FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='in-development';`
- `.backup '<scratchpad>/db-backup.sqlite'`
- `UPDATE tickets SET lane_id='in-pr', pull_request_url='<pr url>', updated_at='<now>' WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27' AND lane_id='in-development';` · `SELECT changes();` · `PRAGMA integrity_check;` · `SELECT lane_id, pull_request_url FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';`
- Moved in-development (In Development) → in-pr (Merge Request Review)

## 2026-12-26 — ticket #301 Merge Request Review (session ec6f74f4)
```sql
SELECT id,lane_id,agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=301;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT name FROM pragma_table_info('tickets') WHERE name LIKE '%pr%' OR name LIKE '%pull%' OR name LIKE '%url%';
SELECT pull_request_url,pull_request_state,branch_name,worktree_path,full_auto,move_on_complete FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';
-- isolated test-app copy only
SELECT project_path,id,name,position FROM swim_lanes WHERE project_path LIKE '%test-board%';
SELECT count(*) FROM tickets WHERE project_path LIKE '%test-board%';
SELECT number,lane_id,agent_run_json FROM tickets WHERE project_path LIKE '%test-board';
UPDATE tickets SET lane_id='prd' WHERE project_path LIKE '%test-board';
UPDATE tickets SET lane_id='idea' WHERE project_path LIKE '%test-board';
-- live DB, before and after merge
SELECT lane_id,json_extract(agent_run_json,'$.sessionId') FROM tickets WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-dev', updated_at='<merge time>' WHERE id='e609d1d0-4595-4a41-9e28-197244bccf27' AND lane_id='in-pr';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #303 (Idea agent, session eef6c846)
```sql
SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=303;
SELECT id,name,position FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.schema tickets
.schema swim_lanes
SELECT agent_prompt, agent_file_path, output_target, orchestrator_prompt, orchestrator_file_path, next_lane_id, auto_run_json, waits_for_pull_request_merge FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='in-dev';
SELECT agent_prompt, agent_file_path, next_lane_id FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='idea';
SELECT number, substr(description,1,1500), labels_json, checklist_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id IN ('prd','b7f35555-ec12-4ded-8094-3a24b30a8510') AND description<>'' ORDER BY updated_at DESC LIMIT 1;
SELECT number, description FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' AND description<>'' ORDER BY updated_at DESC LIMIT 1;
SELECT number, lane_id, description FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND description LIKE '%## Open questions%' ORDER BY updated_at DESC LIMIT 1;
SELECT labels_json, count(*) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json NOT IN ('','[]') GROUP BY 1 ORDER BY 2 DESC LIMIT 8;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t303-description.md') AS TEXT), labels_json='["feature","auto-run"]', updated_at='<now>' WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584' AND lane_id='idea';
UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584' AND lane_id='idea';
SELECT lane_id, typeof(description), length(description), labels_json, branch_name, worktree_path FROM tickets WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #303 (PRD agent, session 83e366fc)
```sql
.schema tickets
SELECT id,name,position FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number,version,lane_id,pull_request_url,branch_name FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id IN ('in-dev','in-production') ORDER BY number DESC LIMIT 6;
SELECT number,branch_name,pull_request_url,pull_request_state,version FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='in-dev';
SELECT description FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=301;
SELECT description FROM tickets WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/after.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584' AND lane_id='prd';
UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584' AND lane_id='prd';
SELECT lane_id,move_to_lane_id,typeof(description),length(description),branch_name,worktree_path FROM tickets WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #303 (Design agent, session 44bb110f)
```sql
.schema tickets
.tables
SELECT id,name,position FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT lane_id,move_to_lane_id,images_json,checklist_json,next_lane_rules_json,length(description) FROM tickets WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584';
SELECT next_lane_id,closes_ticket,full_auto,next_lane_rules_json FROM swim_lanes WHERE id='85cbe823-60ff-4ab2-9268-6e025800da00' AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT number,images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%Design 1%' ORDER BY number DESC LIMIT 2;
SELECT number,title,pull_request_url,branch_name FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='in-dev';
.backup '<scratchpad>/db-backup.sqlite'
-- Attach Design 1; move_to_lane_id pointed at Design itself, cleared so the lane default applies
UPDATE tickets SET images_json=CAST(readfile('<scratchpad>/images.json') AS TEXT), move_to_lane_id=NULL, description=replace(description,'- Next lane after PRD: Design (Next Lane rule 1: lane Release action and dialog are UI).','- Design done: "Design 1" attached; spec in the PRD''s Design section. Next lane: In Development.'), updated_at='<now>' WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00' AND (images_json IS NULL OR images_json IN ('','[]'));
SELECT changes();
SELECT lane_id,move_to_lane_id,typeof(images_json),images_json,instr(description,'Design done') FROM tickets WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584';
PRAGMA integrity_check;
-- Move Design → In Development
UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';
SELECT changes();
SELECT lane_id FROM tickets WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #303 (In Development agent, session b2c775f0)
App queries added (`electron/storage/stateRepository.ts`, `moveReleasedTickets`, one transaction, rolls back unless every UPDATE changes 1 row):
```sql
UPDATE tickets SET version = ?, lane_id = ?, updated_at = ? WHERE id = ? AND project_path = ? AND lane_id = ?;
SELECT * FROM tickets WHERE id = ?;
```
Live DB, read-only, to test the Check against the real lane:
```sql
SELECT id, number, title, description, lane_id AS laneId, branch_name AS branchName, pull_request_url AS pullRequestUrl FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='in-dev';
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT '#'||number||' '||replace(substr(description, instr(lower(description),'## open questions')+17, 90),char(10),' / ') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='in-dev' AND number IN (300,295,293,292,269,263,262,251,247,246,244,242);
```
Isolated test DB (fresh, not a copy of the live one):
```sql
DELETE FROM user_paths WHERE kind='scan';
INSERT INTO user_paths (user_id,kind,path) SELECT id,'scan','<scratch>/projects' FROM users;
INSERT INTO projects (path,name,status,priority,notes,source,has_git,has_package_json,has_readme,last_scanned_at) VALUES (…);
INSERT INTO project_members SELECT '<project>', id, '<now>' FROM users;
INSERT INTO swim_lanes (id,project_path,name,agent_prompt,agent_file_path,position,closes_ticket) VALUES (…); -- 3 lanes
INSERT INTO tickets (id,project_path,lane_id,number,title,description,created_at,pull_request_url) VALUES (…); -- 10 tickets
SELECT lane_id,version,count(*),count(closed_at) FROM tickets GROUP BY 1,2; PRAGMA integrity_check;
```
Move In Development → Merge Request on the live DB:
```sql
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT lane_id,pull_request_url,branch_name,checklist_json FROM tickets WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', pull_request_url='<pr-url>', updated_at='<now>' WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584' AND lane_id='in-development';
SELECT changes();
SELECT lane_id,pull_request_url FROM tickets WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #302 Idea lane (session 68f05e04)
```sql
.schema tickets
SELECT * FROM tickets WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, substr(description,1,1500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id IN ('prd','b7f35555-ec12-4ded-8094-3a24b30a8510') ORDER BY updated_at DESC LIMIT 1;
SELECT path FROM projects WHERE path LIKE '%ProjectTracker%';
SELECT number, lane_id, labels_json, substr(description,1,1800) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=301;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t302-description.md') AS TEXT), labels_json='["chore","branding"]', lane_id='prd', updated_at='2026-12-26T17:56:39.000Z' WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c' AND lane_id='idea';
PRAGMA integrity_check;
SELECT lane_id, branch_name, worktree_path, labels_json, length(description) FROM tickets WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c';
```

## 2026-12-26 — ticket #302 Product Requirements Document (session 2e216c96)
```sql
.schema tickets
SELECT id,lane_id,title,move_to_lane_id,updated_at FROM tickets WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c';
SELECT id,name,position FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.tables
SELECT count(*) FROM tickets WHERE images_json LIKE '%Application Support%';
SELECT count(*) FROM tickets WHERE images_json IS NOT NULL;
SELECT count(*) FROM tickets WHERE description LIKE '%Application Support/Project Tracker%';
-- every table and column, counting old folder / DB file / app name / env var references
SELECT name FROM sqlite_master WHERE type='table';
PRAGMA table_info(<table>);
SELECT sum(cast(<column> AS text) LIKE '<pattern>') FROM <table>;
SELECT images_json,worktree_path,branch_name,full_auto,length(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=301;
SELECT substr(description,-1500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=301;
SELECT images_json,worktree_path,branch_name,full_auto,move_on_complete,checklist_json,length(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=302;
SELECT images_json FROM tickets WHERE images_json IS NOT NULL LIMIT 2;
SELECT count(*) FROM user_settings WHERE cast(value AS text) LIKE '%Project Tracker%';
SELECT <prompt column> FROM <swim_lanes|workflows|lane_store|workflow_store> WHERE <prompt column> IS NOT NULL;
SELECT key,length(value) FROM user_settings;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=description || CAST(readfile('<scratchpad>/t302-prd-section.md') AS TEXT), images_json=json_array('<userData>/attachments/<ticket id>/<uuid>/t302-rename-to-project999.md'), move_to_lane_id='in-development', updated_at='<now>' WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c' AND lane_id='prd' AND images_json IS NULL;
UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c' AND lane_id='prd';
PRAGMA integrity_check;
SELECT lane_id,move_to_lane_id,branch_name,worktree_path,images_json,length(description) FROM tickets WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c';
```

## 2026-12-26 — ticket #302 In Development (session 3c9bff64)
```sql
SELECT number,id FROM tickets WHERE images_json IS NOT NULL AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY number DESC LIMIT 3;
SELECT count(*) FROM tickets;
SELECT count(*) FROM tickets WHERE images_json LIKE '%Project Tracker/attachments/%';
SELECT DISTINCT kind FROM user_paths;
.backup '<scratchpad>/home/Library/Application Support/Project Tracker/project-tracker.sqlite'
-- on the throwaway copy only
UPDATE tickets SET images_json=replace(images_json,'<real userData>/attachments/','<throwaway userData>/attachments/') WHERE images_json IS NOT NULL;
DELETE FROM user_paths WHERE kind='scan';
INSERT INTO user_paths (user_id,kind,path) SELECT id,'scan','<throwaway projects>' FROM users;
UPDATE tickets SET title='WAL ONLY ROW' WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c';
UPDATE tickets SET title='x' WHERE number=302; -- refused: read-only database
SELECT count(*), sum(images_json LIKE '%Project999/attachments/%'), sum(images_json LIKE '%Project Tracker/attachments/%') FROM tickets;
SELECT count(*) FROM projects;
SELECT group_concat(path) FROM user_paths WHERE kind='scan';
-- app: one-time migration (electron/userDataMigration.ts), old database opened read-only
PRAGMA busy_timeout = 5000;
VACUUM INTO '<userData>/project999.sqlite.partial';
PRAGMA integrity_check;
SELECT count(*) AS total FROM tickets;
-- live board: hand the ticket on
SELECT lane_id,move_to_lane_id,pull_request_url,checklist_json,move_on_complete,full_auto FROM tickets WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=description || CAST(readfile('<scratchpad>/dev-notes.md') AS TEXT), lane_id='in-pr', updated_at='<now>' WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c' AND lane_id='in-development';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #302 Merge Request Review (session 62ea479d)
```sql
SELECT lane_id, agent_run_json FROM tickets WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/338', updated_at='<now>' WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c';
SELECT pull_request_url,lane_id FROM tickets WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c';
PRAGMA integrity_check;
PRAGMA table_info(swim_lanes);
SELECT count(*) FROM <swim_lanes|projects> WHERE <prompt column> LIKE '%project-tracker.sqlite%';
-- app: on every open (electron/storage/stateRepository.ts)
UPDATE tickets SET images_json = replace(images_json, <old attachments prefix>, <new attachments prefix>) WHERE instr(images_json, <old attachments prefix>) > 0;
-- throwaway copy only
.backup '<scratchpad>/home/Library/Application Support/Project Tracker/project-tracker.sqlite'
UPDATE tickets SET images_json=replace(images_json,'<real userData>/attachments/','<throwaway userData>/attachments/') WHERE images_json IS NOT NULL;
DELETE FROM user_paths WHERE kind='scan';
INSERT INTO user_paths(user_id,kind,path) SELECT id,'scan','<scratchpad>/projects' FROM users;
SELECT count(*), sum(images_json LIKE '%Project999/attachments/%') FROM tickets;
SELECT j.value FROM tickets, json_each(images_json) j WHERE j.value LIKE '%.png' LIMIT 1;
UPDATE tickets SET title='x' WHERE number=302; -- refused: read-only database
-- live board: after merge
SELECT agent_run_json FROM tickets WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c';
UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='e82d21e9-7c0c-4fb6-a282-c4b21cdfcf2c' AND lane_id='in-pr';
```

## 2026-12-26 — ticket #303 Merge Request Review (session 5e4546b8)
```sql
SELECT lane_id, agent_run_json, updated_at FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=303;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT id, closes_ticket FROM swim_lanes WHERE project_path LIKE '%ProjectTracker/electron-app' AND id LIKE 'in-%';
SELECT * FROM project_paths WHERE path LIKE '%ProjectTracker/electron-app';
SELECT * FROM project_members WHERE project_path LIKE '%ProjectTracker/electron-app';
SELECT number,pull_request_url,branch_name FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='in-dev';
SELECT pull_request_url,lane_id FROM tickets WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584';
-- throwaway copy only: a release board with 4 tickets, every other project removed
.backup '<scratch>/userdata/project999.sqlite'
INSERT INTO projects(path,name,...) SELECT '<scratch>/projects/release-board','release-board',... FROM projects WHERE path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
INSERT INTO swim_lanes(project_path,...) SELECT '<scratch>/projects/release-board',... FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
UPDATE swim_lanes SET agent_prompt='',orchestrator_prompt='',full_auto=0 WHERE project_path='<scratch>/projects/release-board';
DELETE FROM projects WHERE path<>'<scratch>/projects/release-board';
INSERT INTO project_members SELECT '<scratch>/projects/release-board',id,'2026-01-01' FROM users;
INSERT INTO tickets(id,project_path,lane_id,number,title,description,created_at,updated_at,pull_request_url) VALUES('t<N>','<scratch>/projects/release-board','in-dev',<N>,...);
SELECT id,lane_id,version,closed_at IS NOT NULL FROM tickets;
-- live board: after merge
SELECT agent_run_json FROM tickets WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='0783a5ff-c8f0-40dc-9b0a-3c13151a5584' AND lane_id='in-pr';
PRAGMA integrity_check;
```

## Ticket #304 — Idea agent (2026-12-26)

```sql
PRAGMA table_info(tickets);
SELECT * FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = CAST(readfile('<scratchpad>/t304-desc.md') AS TEXT), lane_id = 'prd', updated_at = '2026-12-26T18:56:51.000Z' WHERE id = '1ceade28-ba81-4cb4-bc20-04e87e03b908';
PRAGMA integrity_check;
SELECT lane_id, branch_name, worktree_path, typeof(description), length(description) FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
```

## 2026-12-26 — ticket #304 Product Requirements Document (session 0a24270e)
```sql
SELECT lane_id, move_to_lane_id, branch_name, worktree_path, full_auto, images_json FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT description FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
SELECT number, substr(description,-500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND description LIKE '%docs/prd/%' ORDER BY number DESC LIMIT 2;
SELECT number, images_json FROM tickets WHERE project_path LIKE '%ProjectTracker/electron-app' AND number IN (303,302,254);
SELECT length(lead_orchestrator_prompt) FROM projects WHERE path LIKE '%ProjectTracker/electron-app';
SELECT lead_orchestrator_prompt FROM projects WHERE path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
.backup '<scratchpad>/db-backup.sqlite'
BEGIN IMMEDIATE;
UPDATE tickets SET description = description || CAST(readfile('<scratchpad>/t304-prd-section.md') AS TEXT), images_json = json_insert(images_json, '$[#]', '<attachments>/1ceade28-ba81-4cb4-bc20-04e87e03b908/<uuid>/t304-lead-orchestrator-panel-settings.md'), move_to_lane_id = '85cbe823-60ff-4ab2-9268-6e025800da00', updated_at = '<now>' WHERE id = '1ceade28-ba81-4cb4-bc20-04e87e03b908' AND lane_id = 'prd';
COMMIT;
PRAGMA integrity_check;
SELECT lane_id, move_to_lane_id, typeof(description), substr(description,-420), images_json FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
UPDATE tickets SET lane_id = '85cbe823-60ff-4ab2-9268-6e025800da00', updated_at = '<now>' WHERE id = '1ceade28-ba81-4cb4-bc20-04e87e03b908' AND lane_id = 'prd';
SELECT lane_id FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
```

## 2026-12-26 — ticket #304 Design (session 407c7aad)
```sql
SELECT lane_id, move_to_lane_id, full_auto, images_json FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
SELECT id,name,position FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (301,303,305);
SELECT next_lane_id,full_auto,next_lane_rules_json FROM swim_lanes WHERE id='85cbe823-60ff-4ab2-9268-6e025800da00' AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT substr(description,-420), checklist_json, updated_at FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
.backup '<scratchpad>/db-backup.sqlite'
-- Attach Design 1; move_to_lane_id pointed at Design itself, cleared so the lane default applies
UPDATE tickets SET images_json=json_insert(images_json,'$[#]','<attachments>/1ceade28-ba81-4cb4-bc20-04e87e03b908/<uuid>/Design 1.png'), move_to_lane_id=NULL, description=replace(description,'- Next lane: Design (UI), then In Development on the same branch and worktree.','- Design done: "Design 1" attached; spec in the PRD''s Design section. Next lane: In Development, same branch and worktree.'), updated_at='<now>' WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';
SELECT changes();
SELECT lane_id,move_to_lane_id,typeof(images_json),images_json,instr(description,'Design done') FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
PRAGMA integrity_check;
-- Move Design → In Development
UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';
SELECT changes();
SELECT lane_id FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #304 In Development (session c11ddc68)
App code (new):
```sql
ALTER TABLE projects ADD COLUMN lead_orchestrator_file_path TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN lead_orchestrator_poll_minutes INTEGER NOT NULL DEFAULT 2;
ALTER TABLE projects ADD COLUMN lead_orchestrator_poll_active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE projects ADD COLUMN lead_orchestrator_agent_id TEXT;
ALTER TABLE projects ADD COLUMN lead_orchestrator_model TEXT NOT NULL DEFAULT '';
-- updateLeadOrchestratorSettings: only the patched columns are listed
UPDATE projects SET lead_orchestrator_file_path = ?, lead_orchestrator_poll_minutes = ?, lead_orchestrator_poll_active = ?, lead_orchestrator_agent_id = ?, lead_orchestrator_model = ? WHERE path = ?;
-- readBoards
SELECT path, lead_orchestrator_file_path, lead_orchestrator_poll_minutes, lead_orchestrator_poll_active, lead_orchestrator_agent_id, lead_orchestrator_model FROM projects WHERE path IN (SELECT project_path FROM project_members WHERE user_id = ?);
```
Test (older database): `ALTER TABLE projects DROP COLUMN lead_orchestrator_<file_path|poll_minutes|poll_active|agent_id|model>;`

Ticket move:
```sql
SELECT id, lane_id, move_to_lane_id, move_on_complete, pull_request_url FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908' AND lane_id='in-development';
SELECT changes();
PRAGMA integrity_check;
SELECT lane_id FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
```

## 2026-12-26 — ticket #304 Merge Request Review (session 07146cc6)
```sql
SELECT agent_run_json, lane_id FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
PRAGMA table_info(tickets);
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/341', updated_at='<now>' WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
SELECT changes();
PRAGMA integrity_check;
SELECT lane_id, pull_request_url, json_extract(agent_run_json,'$.sessionId') FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
-- Ownership check before the merge
SELECT json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt'), lane_id FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
-- After the merge
UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908' AND lane_id='in-pr';
SELECT changes();
PRAGMA integrity_check;
SELECT lane_id FROM tickets WHERE id='1ceade28-ba81-4cb4-bc20-04e87e03b908';
```
Isolated app copy (test run, read-only):
```sql
SELECT path, lead_orchestrator_file_path, lead_orchestrator_poll_minutes, lead_orchestrator_poll_active, lead_orchestrator_agent_id, lead_orchestrator_model FROM projects WHERE lead_orchestrator_agent_id IS NOT NULL;
SELECT count(*) FROM projects WHERE lead_orchestrator_poll_minutes=2;
SELECT path, lead_orchestrator_file_path FROM projects WHERE path LIKE '%test-board%';
SELECT * FROM user_paths WHERE kind='scan';
SELECT count(*) FROM swim_lanes WHERE project_path LIKE '%test-board';
```

## 2026-12-26 — ticket #305 Idea (session d4c1a33b)
```sql
SELECT * FROM tickets WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, labels_json, substr(description,1,600) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id IN ('prd','in-production') AND title LIKE 'BUG%' ORDER BY updated_at DESC LIMIT 2;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t305-description.md') AS TEXT), labels_json='["bug","orchestrator","settings"]', updated_at='<now>' WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411' AND lane_id='idea';
SELECT lane_id, labels_json, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #305 PRD (session b3bbcf4f)
```sql
PRAGMA table_info(tickets);
SELECT * FROM tickets WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number,lane_id,substr(description,max(1,instr(description,'PRD')-150),400) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number BETWEEN 298 AND 304 AND description LIKE '%PRD%';
.backup '<scratchpad>/db-backup.sqlite'
SELECT description FROM tickets WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
UPDATE tickets SET description=CAST(readfile('<scratchpad>/new.md') AS TEXT), updated_at='<now>' WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
UPDATE tickets SET move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411' AND lane_id='prd';
UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411' AND lane_id='prd';
SELECT lane_id,move_to_lane_id,typeof(description),length(description),branch_name,worktree_path FROM tickets WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #305 Design (session 8977bbab)
```sql
PRAGMA table_info(swim_lanes);
PRAGMA table_info(tickets);
SELECT * FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT id,lane_id,title,labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=305;
SELECT position,id,name,next_lane_id,full_auto,substr(next_lane_rules_json,1,700) FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT id,lane_id,move_to_lane_id,move_on_complete,move_rules,move_rules_passed_lane_id,ready_lane_id,next_lane_rules_json,full_auto,labels_json,checklist_json,images_json,updated_at FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=305;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';
PRAGMA integrity_check;
SELECT lane_id,updated_at FROM tickets WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
```

## 2026-12-26 — ticket #305 In Development (session 85408d74)
```sql
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT lane_id,move_on_complete,move_to_lane_id,branch_name,worktree_path,length(checklist_json) FROM tickets WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', updated_at='<now>' WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411' AND lane_id='in-development';
PRAGMA integrity_check;
SELECT lane_id,updated_at FROM tickets WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
-- isolated test-app copy only
SELECT name FROM sqlite_master WHERE sql LIKE '%lead_orch%';
```

## 2026-12-26 — ticket #305 Merge Request Review (session 2c46a99c)
```sql
SELECT id,lane_id,agent_run_json FROM tickets WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
PRAGMA table_info(tickets);
SELECT pull_request_url,pull_request_state,move_on_complete,checklist_json FROM tickets WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/340', updated_at='<now>' WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
SELECT lane_id,pull_request_url FROM tickets WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
SELECT agent_run_json FROM tickets WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411';
UPDATE tickets SET lane_id='in-dev', updated_at='<now>' WHERE id='15e44d1e-968d-45bd-92ee-249325e3a411' AND lane_id='in-pr';
PRAGMA integrity_check;
-- isolated test-app copy only
SELECT name,sql FROM sqlite_master WHERE sql LIKE '%lead_orch%';
```

## 2026-12-26 — ticket #307 Idea (session f548ab90)
```sql
-- old DB (~/Library/Application Support/Project Tracker/project-tracker.sqlite), returned no row
SELECT * FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
PRAGMA table_info(tickets);
-- Project999 DB
SELECT project_path,number,lane_id,title,description,branch_name,worktree_path,labels_json,checklist_json FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
SELECT number,lane_id,labels_json,checklist_json,substr(description,1,900) d FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id IN ('prd','b7f35555-ec12-4ded-8094-3a24b30a8510') AND description<>'' ORDER BY updated_at DESC LIMIT 2;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t307-desc.md') AS TEXT), labels_json='["bug","release"]', updated_at='<now>' WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb' AND lane_id='idea';
UPDATE tickets SET lane_id='prd', updated_at='<now>' WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb' AND lane_id='idea';
SELECT lane_id,labels_json,length(description),typeof(description),branch_name,worktree_path FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #307 PRD (session 5bd975a0)
```sql
-- Project999 DB
.schema tickets
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT lane_id,move_to_lane_id,length(description) FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
SELECT images_json,branch_name,worktree_path,move_to_lane_id,move_on_complete,checklist_json,next_lane_rules_json FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
SELECT images_json,worktree_path,lane_id,substr(description,1,2500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=305;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=description||CAST(readfile('<scratchpad>/t307-prd-append.md') AS TEXT), move_to_lane_id='in-development', updated_at='<now>' WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb' AND lane_id='prd';
SELECT lane_id,move_to_lane_id,length(description),typeof(description) FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
PRAGMA integrity_check;
UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb' AND lane_id='prd';
SELECT lane_id,branch_name,worktree_path FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
```

## 2026-12-26 — ticket #307 In Development (session 19d0f91f)
```sql
-- Project999 DB
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT lane_id,move_to_lane_id,move_on_complete,branch_name,worktree_path,checklist_json FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', move_to_lane_id=NULL, updated_at='<now>' WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb' AND lane_id='in-development';
SELECT lane_id,move_to_lane_id FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #307 Merge Request Review (session fd2f48cb)
```sql
-- both DBs, read-only
SELECT id,lane_id,updated_at,agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=307;
SELECT max(updated_at) FROM tickets;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
-- Project999 DB
SELECT group_concat(name) FROM pragma_table_info('tickets');
SELECT id,name,next_lane_id,full_auto,next_lane_rules_json,substr(agent_prompt,1,1500) FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id IN ('in-pr','in-dev','383018b4-53a8-4cf2-9de1-d4fe7e094017','34cd791f-316b-41d6-973d-a59f26f7cb99');
SELECT pull_request_url,pull_request_state,move_to_lane_id,move_on_complete,full_auto,checklist_json,move_rules FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
SELECT number,lane_id,title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (311,312,313);
.backup '<scratchpad>/db-backup.sqlite'
PRAGMA busy_timeout=5000;
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/346', updated_at='<now>' WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
SELECT pull_request_url,lane_id FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
SELECT agent_run_json FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
UPDATE tickets SET lane_id='in-dev', move_to_lane_id=NULL, updated_at='<now>' WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb' AND lane_id='in-pr';
SELECT lane_id,move_to_lane_id FROM tickets WHERE id='7831d02c-ce58-439b-8fbe-b9e21c5722eb';
## 2026-12-26T20:29:55.000Z — ticket #306 (Idea agent, session b14014ca)
```sql
-- ~/Library/Application Support/Project Tracker/project-tracker.sqlite (ticket not there)
SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=306;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.schema tickets
SELECT id,project_path,lane_id,number,title,description,branch_name,worktree_path,labels_json,checklist_json,full_auto,next_lane_rules_json FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
-- each ~/Library/Application Support/Project*/*.sqlite
SELECT lane_id,number,title FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
-- ~/Library/Application Support/Project999/project999.sqlite
SELECT id,project_path,lane_id,title,description,branch_name,worktree_path,labels_json,checklist_json,full_auto FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, substr(description,1,600) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id='prd' ORDER BY updated_at DESC LIMIT 1;
SELECT number, labels_json, substr(description,1,900) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id NOT IN ('idea','backlog') AND length(description)>200 ORDER BY updated_at DESC LIMIT 1;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('docs/tickets/t306-release-button-progress-bar.md') AS TEXT), labels_json='["ui","release"]', updated_at='2026-12-26T20:29:55.000Z' WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
UPDATE tickets SET lane_id='prd', updated_at='2026-12-26T20:29:55.000Z' WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
PRAGMA integrity_check;
SELECT lane_id, labels_json, typeof(description), length(description), branch_name, worktree_path FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
```

## 2026-12-26T20:31:35.000Z — ticket #306 (PRD agent, session 7a3d93fb)
```sql
-- ~/Library/Application Support/Project999/project999.sqlite
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT lane_id,number,title,branch_name,worktree_path,move_to_lane_id,move_on_complete,checklist_json,full_auto,length(description) FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
SELECT name FROM pragma_table_info('tickets');
SELECT number,lane_id,external_links_json,substr(images_json,1,200) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND (description LIKE '%PRD%' OR external_links_json LIKE '%.md%') ORDER BY number DESC LIMIT 8;
SELECT name FROM sqlite_master WHERE type='table';
SELECT move_to_lane_id,external_links_json,images_json,agent_run_json,next_lane_rules_json FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
SELECT id FROM tickets WHERE number=302 AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
.backup '<scratchpad>/db-backup.sqlite'
SELECT description FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
UPDATE tickets SET description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), images_json=json_array('<attachments>/efe0c80c-8205-4625-8918-e1d52852376e/600f7d73-14bc-4f23-bd6c-e3eddcf70b39/t306-release-button-progress-bar.md'), updated_at='2026-12-26T20:31:35.000Z' WHERE id='efe0c80c-8205-4625-8918-e1d52852376e' AND lane_id='prd' AND coalesce(images_json,'') IN ('','[]');
UPDATE tickets SET move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='efe0c80c-8205-4625-8918-e1d52852376e' AND lane_id='prd';
SELECT lane_id,move_to_lane_id,images_json,typeof(description),length(description) FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', move_to_lane_id=NULL, updated_at='<now>' WHERE id='efe0c80c-8205-4625-8918-e1d52852376e' AND lane_id='prd';
SELECT lane_id,move_to_lane_id FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
PRAGMA integrity_check;
```

## 2026-12-26T20:38:36.000Z — ticket #306 (Design agent, session f9c1e40f)
```sql
-- ~/Library/Application Support/Project999/project999.sqlite
SELECT id,name,position,next_lane_id,full_auto,next_lane_rules_json FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT lane_id,move_to_lane_id,images_json,checklist_json,next_lane_rules_json,typeof(description),length(description) FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
SELECT number,images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%Design 1%' ORDER BY number DESC LIMIT 2;
SELECT description FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET images_json=json_insert(images_json,'$[#]','<attachments>/efe0c80c-8205-4625-8918-e1d52852376e/4d8aba79-14de-4fdd-98f8-e42a88619f35/Design 1.png'), description=description||'<Design section>', updated_at='2026-12-26T20:38:36.000Z' WHERE id='efe0c80c-8205-4625-8918-e1d52852376e' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';
SELECT changes();
SELECT lane_id,move_to_lane_id,images_json,typeof(images_json),typeof(description),length(description) FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
PRAGMA integrity_check;
-- Move Design → In Development
UPDATE tickets SET lane_id='in-development', updated_at='<now>' WHERE id='efe0c80c-8205-4625-8918-e1d52852376e' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';
SELECT changes();
SELECT lane_id FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
PRAGMA integrity_check;
```

## 2026-12-26T21:53:14.000Z — ticket #306 (In Development agent, session 88c51d68)
```sql
-- ~/Library/Application Support/Project999/project999.sqlite
SELECT lane_id,move_to_lane_id,move_on_complete,json_array_length(checklist_json) FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
SELECT id,name,next_lane_id,full_auto FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
-- Move In Development → Merge Request Review
UPDATE tickets SET lane_id='in-pr', move_to_lane_id=NULL, updated_at='2026-12-26T21:53:14.000Z' WHERE id='efe0c80c-8205-4625-8918-e1d52852376e' AND lane_id='in-development';
SELECT changes();
SELECT lane_id,move_to_lane_id FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
PRAGMA integrity_check;
```

## 2026-12-26T21:58:26.000Z — ticket #306 (Merge Request Review agent, session df3e87ca)
```sql
-- ~/Library/Application Support/Project999/project999.sqlite
SELECT id,lane_id,move_to_lane_id,agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=306;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT name FROM pragma_table_info('tickets');
SELECT pull_request_url,pull_request_state,worktree_path,branch_name FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=306;
SELECT number,lane_id,title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (311,312,313);
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/345', updated_at='2026-12-26T21:58:26.000Z' WHERE id='efe0c80c-8205-4625-8918-e1d52852376e' AND coalesce(pull_request_url,'')='';
SELECT changes();
SELECT lane_id,pull_request_url FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
PRAGMA integrity_check;
-- Ownership check before merge
SELECT lane_id, json_extract(agent_run_json,'$.sessionId'), json_extract(agent_run_json,'$.startedAt') FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
-- After merge: Merge Request Review → Release (in-dev)
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-dev', move_to_lane_id=NULL, updated_at='<now>' WHERE id='efe0c80c-8205-4625-8918-e1d52852376e' AND lane_id='in-pr';
SELECT changes();
SELECT lane_id,move_to_lane_id FROM tickets WHERE id='efe0c80c-8205-4625-8918-e1d52852376e';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #309 Idea (session aa03c37e)
```sql
-- legacy DB (Project Tracker/project-tracker.sqlite) — ticket not there; app migrated to Project999/project999.sqlite
SELECT * FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
PRAGMA table_info(tickets);
SELECT id,number,lane_id,title,description,branch_name FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=309;
SELECT id,project_path,number,lane_id,title,description,branch_name,worktree_path,labels_json,checklist_json FROM tickets WHERE id LIKE '6bca0877%' OR (number=309);
SELECT max(number), max(updated_at) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
-- Project999/project999.sqlite
SELECT id,number,lane_id,title,description,branch_name,worktree_path,labels_json,checklist_json FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
SELECT DISTINCT labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND labels_json LIKE '%bug%' LIMIT 3;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t309-desc.md') AS TEXT), labels_json='["bug","lane-store","workflows"]', lane_id='prd', updated_at='<now>' WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333' AND lane_id='idea';
SELECT lane_id,labels_json,typeof(description),length(description) FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #309 Product Requirements Document (session f8c35bca)
```sql
-- Project999/project999.sqlite
PRAGMA table_info(tickets);
SELECT lane_id,move_to_lane_id,attachments_json,checklist_json,move_on_complete,worktree_path,branch_name,updated_at FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333'; -- failed: no attachments_json column
SELECT number,lane_id,attachments_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number BETWEEN 303 AND 308; -- failed: same
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.tables
SELECT lane_id,move_to_lane_id,move_rules,move_on_complete,worktree_path,branch_name,checklist_json,images_json,updated_at FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
SELECT number,lane_id,move_to_lane_id,title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number>=285 ORDER BY number;
SELECT description FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=307;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=description || <heading> || CAST(readfile('docs/prd/t309-add-published-lane-while-agents-run.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333' AND lane_id='prd';
SELECT typeof(description),length(description),move_to_lane_id FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333' AND lane_id='prd';
SELECT lane_id,move_to_lane_id FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #309 Design (session d280dfb5)
```sql
-- legacy DB (Project Tracker/project-tracker.sqlite), read-only; ticket not there
SELECT id,name,position FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT sql FROM sqlite_master WHERE name IN ('swim_lanes','tickets');
SELECT * FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND (id LIKE '%design%' OR name LIKE '%Design%');
SELECT lane_id,labels_json,substr(images_json,1,300),checklist_json,move_to_lane_id,move_on_complete,full_auto,next_lane_rules_json,move_rules FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
SELECT number,substr(images_json,1,500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%Design%' ORDER BY number DESC LIMIT 4;
SELECT id,name,updated_at FROM lane_store_entries; -- failed: no such table
.tables
SELECT id,number,project_path,lane_id,title,images_json,next_lane_rules_json,move_to_lane_id,full_auto FROM tickets WHERE number=309 OR id LIKE '6bca0877%';
SELECT id,name,lane_id FROM lane_store;
SELECT count(*),store_entry_id FROM lane_store_versions GROUP BY 2; -- failed: no store_entry_id column
-- both DBs
SELECT max(number),max(updated_at),count(*) FROM tickets WHERE project_path LIKE '%electron-app';
SELECT project_path,number,lane_id,title FROM tickets WHERE number IN (308,309,310);
-- Project999/project999.sqlite
SELECT lane_id,move_to_lane_id,move_on_complete,full_auto,images_json,next_lane_rules_json,checklist_json,agent_run_json FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
SELECT id,name,next_lane_id,full_auto,next_lane_rules_json FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number,images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%Design %' ORDER BY number DESC LIMIT 2;
-- bun run test-app --ticket <ticket-id>: isolated .backup copy, deleted afterwards
.backup '<scratchpad>/db-backup.sqlite'
PRAGMA busy_timeout=5000;
UPDATE tickets SET images_json=json_insert(coalesce(images_json,'[]'),'$[#]','<attachments>/6bca0877-1512-4ce8-8d18-b70be1f62333/45b90a48-cced-449f-a464-901ae4116c11/Design 1.png'), updated_at='<now>' WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
SELECT images_json,typeof(images_json),lane_id FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
SELECT number,lane_id,move_to_lane_id FROM tickets WHERE project_path LIKE '%electron-app' AND number>=296;
UPDATE tickets SET lane_id='in-development', move_to_lane_id=NULL, updated_at='<now>' WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';
SELECT lane_id,move_to_lane_id FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #309 In Development (session 35cbb565)
```sql
-- bun run test-app --ticket <ticket-id>: isolated .backup copy, deleted afterwards
SELECT id,name,lane_id FROM lane_store;
SELECT entry_id,count(*) FROM lane_store_versions GROUP BY 1;
SELECT id,position FROM swim_lanes WHERE project_path='<scratch>/projects/test-board' ORDER BY position;
SELECT number,lane_id FROM tickets WHERE project_path='<scratch>/projects/test-board';
-- Project999/project999.sqlite
SELECT lane_id,move_to_lane_id,move_on_complete,full_auto,next_lane_rules_json,checklist_json,agent_run_json FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
SELECT id,name,next_lane_id FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT sql FROM sqlite_master WHERE name='tickets';
.backup '<scratchpad>/db-backup.sqlite'
PRAGMA busy_timeout=5000;
UPDATE tickets SET lane_id='in-pr', move_to_lane_id=NULL, updated_at='<now>' WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333' AND lane_id='in-development';
SELECT lane_id,move_to_lane_id FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #309 Merge Request Review (session 40095504)
```sql
-- bun run test-app --ticket <ticket-id>: isolated .backup copy, deleted afterwards
SELECT id,name,lane_id FROM lane_store;
SELECT entry_id,count(*) FROM lane_store_versions GROUP BY 1;
SELECT id,name,position,length(agent_prompt),agent_file_path FROM swim_lanes WHERE project_path LIKE '%test-board' ORDER BY position;
SELECT number,title,lane_id,move_to_lane_id,full_auto FROM tickets WHERE project_path LIKE '%test-board';
UPDATE tickets SET full_auto=1, move_to_lane_id='in-qa', checklist_json='<one done item>' WHERE project_path LIKE '%test-board' AND number=1;
PRAGMA integrity_check;
-- Project999/project999.sqlite
SELECT lane_id,move_to_lane_id,move_on_complete,agent_run_json,checklist_json FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
SELECT id,name,next_lane_id FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT group_concat(name) FROM pragma_table_info('tickets');
SELECT number,lane_id,title FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND (description LIKE '%agents are running%' OR description LIKE '%Error invoking remote%' OR description LIKE '%assertNoAgentsRunning%') ORDER BY number;
SELECT max(number) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT sql FROM sqlite_master WHERE name='tickets';
SELECT number,substr(description,1,700) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (239,263,277);
SELECT number,lane_id,title FROM tickets WHERE project_path LIKE '%ProjectTracker/electron-app' AND (description LIKE '%ipcErrorMessage%' OR description LIKE '%boardRunningItems%' OR title LIKE '%IPC%');
SELECT * FROM tickets WHERE number=310 AND project_path LIKE '%ProjectTracker/electron-app';
.backup '<scratchpad>/db-backup.sqlite'
PRAGMA busy_timeout=5000;
INSERT INTO tickets (id,project_path,lane_id,number,title,description,created_at,updated_at,labels_json) SELECT '<uuid>','/Users/nicktag/Code/Projects/ProjectTracker/electron-app','af61e99e-30c1-407c-a215-d9b479ab84f9',max(number)+1,'<title>',CAST(readfile('<scratchpad>/<file>.md') AS TEXT),'<now>','<now>','<labels>' FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app'; -- run twice: #311, #312
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/342', updated_at='<now>' WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
SELECT number,lane_id,title,typeof(description) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number>=309;
SELECT pull_request_url,lane_id FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=309; -- ownership re-check before merge
UPDATE tickets SET lane_id='in-dev', move_to_lane_id=NULL, updated_at='<now>' WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333' AND lane_id='in-pr'; -- after merge
SELECT lane_id,move_to_lane_id FROM tickets WHERE id='6bca0877-1512-4ce8-8d18-b70be1f62333';
PRAGMA integrity_check;

## 2026-12-26 — ticket #308 Idea (session 738a15a6)
```sql
-- old path ~/Library/Application Support/Project Tracker/project-tracker.sqlite: stale since app rename, ticket missing there
SELECT * FROM tickets WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
PRAGMA table_info(tickets);
SELECT id,lane_id,title,description,branch_name,worktree_path,labels_json,checklist_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=308;
SELECT count(*) FROM tickets; SELECT project_path,number,lane_id FROM tickets WHERE number=308 OR title LIKE '%switching from one workflow%';
SELECT max(number), max(updated_at) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT number,lane_id,substr(title,1,50) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY number DESC LIMIT 5;
-- live DB ~/Library/Application Support/Project999/project999.sqlite
SELECT id,lane_id,title,description,branch_name,worktree_path,labels_json,checklist_json,full_auto FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=308;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT p.active_workflow_id, w.id, w.name, w.store_entry_id IS NOT NULL FROM workflows w JOIN projects p ON p.path=w.project_path WHERE w.project_path='<path>';
SELECT w.name, json_extract(j.value,'$.id'), length(json_extract(j.value,'$.agent_prompt')), json_extract(j.value,'$.agent_file_path') FROM workflows w, json_each(w.lanes_json) j WHERE w.project_path='<path>' ORDER BY w.name, json_extract(j.value,'$.position');
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = CAST(readfile('<scratchpad>/t308-desc.md') AS TEXT), labels_json = '["bug"]', lane_id = 'prd', updated_at = '<now>' WHERE id = 'f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8' AND lane_id = 'idea';
PRAGMA integrity_check;
SELECT lane_id, typeof(description), length(description), labels_json, branch_name, worktree_path FROM tickets WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8';
SELECT DISTINCT labels_json FROM tickets WHERE labels_json LIKE '%bug%' LIMIT 3;
```

## 2026-12-26 — ticket #308 Product Requirements Document (session 8daf8e33)
```sql
-- live DB ~/Library/Application Support/Project999/project999.sqlite
.schema tickets / swim_lanes / workflows
SELECT id,number,lane_id,title,move_to_lane_id,updated_at FROM tickets WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8';
SELECT id,name,position FROM swim_lanes WHERE project_path='<path>' ORDER BY position;
SELECT w.id,w.name,w.store_entry_id,w.synced_at,w.synced_fingerprint IS NOT NULL,p.active_workflow_id FROM workflows w JOIN projects p ON p.path=w.project_path;
SELECT w.name,json_extract(j.value,'$.id'),json_extract(j.value,'$.name'),length(json_extract(j.value,'$.agent_prompt')),length(json_extract(j.value,'$.current_agent_orchestrator_prompt')),json_extract(j.value,'$.agent_file_path'),json_extract(j.value,'$.store_entry_id') FROM workflows w,json_each(w.lanes_json) j WHERE w.project_path='<path>';
SELECT id,length(agent_prompt),length(current_agent_orchestrator_prompt),store_entry_id,synced_at FROM swim_lanes WHERE project_path='<path>';
SELECT id,name,origin_project_path,updated_at,length(lanes_json) FROM workflow_store;
SELECT id,name,updated_at FROM lane_store;
SELECT description FROM tickets WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8';
SELECT number,substr(description,-900) FROM tickets WHERE project_path='<path>' AND number IN (305,304);
SELECT branch_name,worktree_path,checklist_json,external_links_json,full_auto,move_on_complete,next_lane_rules_json FROM tickets WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8';
SELECT number,images_json,external_links_json FROM tickets WHERE project_path='<path>' AND number IN (299,300,304,305);
SELECT count(*) FROM tickets WHERE external_links_json LIKE '%docs/prd%';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description = description || char(10,10) || CAST(readfile('<scratchpad>/t308-prd-note.md') AS TEXT), images_json = json_array('<attachments>/<ticket id>/<uuid>/t308-prompts-lost-on-workflow-switch.md'), move_to_lane_id = 'in-development', updated_at = '<now>' WHERE id = 'f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8' AND lane_id = 'prd' AND images_json IS NULL;
UPDATE tickets SET lane_id = 'in-development', updated_at = '<now>' WHERE id = 'f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8' AND lane_id = 'prd';
PRAGMA integrity_check;
SELECT lane_id,move_to_lane_id,typeof(description),length(description),images_json,branch_name,worktree_path FROM tickets WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8';
-- throwaway repro test ran the repository's own queries on a temp DB only
```

## 2026-12-26 — ticket #308 In Development (session e409920d)
```sql
-- app queries added: StateRepository.updateWorkflowLane (lane text saved to a named workflow)
SELECT active_workflow_id FROM projects WHERE path = ?;
SELECT * FROM workflows WHERE project_path = ? AND id = ?;
UPDATE workflows SET lanes_json = ? WHERE project_path = ? AND id = ?;
-- when the named workflow is active: the existing updateSwimLane queries
-- isolated test-app copy only
SELECT lanes_json FROM workflows WHERE project_path=? AND id=?;
UPDATE workflows SET lanes_json=? WHERE project_path=? AND id=?;
-- live DB ~/Library/Application Support/Project999/project999.sqlite
SELECT lane_id,move_to_lane_id,checklist_json,pull_request_url,pull_request_state,external_links_json FROM tickets WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8';
SELECT id,name,next_lane_id FROM swim_lanes WHERE project_path='<path>' ORDER BY position;
SELECT number,pull_request_url,pull_request_state,external_links_json FROM tickets WHERE project_path='<path>' AND number IN (304,305,307);
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', move_to_lane_id=NULL, pull_request_url='<pr url>', pull_request_state='open', updated_at='<now>' WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8' AND lane_id='in-development';
PRAGMA integrity_check;
SELECT lane_id,move_to_lane_id,pull_request_url,pull_request_state FROM tickets WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8';
```

## 2026-12-26 — ticket #308 Merge Request Review (session b2560ac4)
```sql
-- live DB ~/Library/Application Support/Project999/project999.sqlite
SELECT lane_id, agent_run_json FROM tickets WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8';
SELECT id,name FROM swim_lanes WHERE project_path='<path>' ORDER BY position;
SELECT group_concat(name) FROM pragma_table_info('tickets');
SELECT number,lane_id,title FROM tickets WHERE project_path='<path>' AND (title LIKE '%workflow%' OR title LIKE '%clone%') ORDER BY number DESC LIMIT 20;
SELECT max(number) FROM tickets WHERE project_path='<path>';
SELECT sql FROM sqlite_master WHERE name='tickets';
SELECT pull_request_url,move_to_lane_id,move_on_complete,full_auto,checklist_json FROM tickets WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8';
.backup '<scratchpad>/db-backup.sqlite'
INSERT INTO tickets (id,project_path,lane_id,number,title,description,created_at,updated_at,labels_json) SELECT '<uuid>','<path>','<backlog lane>',max(number)+1,'<title>',CAST(readfile('<scratchpad>/pattern.md') AS TEXT),'<now>','<now>','["bug"]' FROM tickets WHERE project_path='<path>'; -- #313
PRAGMA integrity_check;
SELECT number,lane_id,typeof(description),title FROM tickets WHERE id='<uuid>';
-- after the merge
UPDATE tickets SET lane_id='in-dev', move_to_lane_id=NULL, pull_request_state='merged', pull_request_merged_at='<mergedAt>', updated_at='<now>' WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8' AND lane_id='in-pr';
PRAGMA integrity_check;
SELECT lane_id,pull_request_state,agent_run_json FROM tickets WHERE id='f53e830e-a8bc-43d4-8f9d-ed1c5a3022e8';
-- isolated test-app copy only
SELECT project_path,id,name,length(lanes_json) FROM workflows;
SELECT path,active_workflow_id FROM projects;
SELECT id,name,lanes_json FROM workflows WHERE project_path=? ORDER BY position;
SELECT id FROM swim_lanes WHERE project_path=? AND name=?;
```

## 2026-12-26 — ticket #314 Idea to PRD
```sql
SELECT group_concat(name) FROM pragma_table_info('tickets');
SELECT number,title,lane_id,description,branch_name,updated_at FROM tickets WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0';
SELECT id,name,next_lane_id FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT worktree_path,full_auto,move_to_lane_id,checklist_json,labels_json FROM tickets WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0';
UPDATE tickets SET description='## Context
In the existing ticket modal, users have to scroll past the ticket details to run an agent, return to its tab, or delete the ticket. Group these actions at the top and move the timestamps to the bottom so users can reach the controls as soon as they open a ticket.

## Acceptance criteria
- Group fullscreen/restore, Clone ticket, and Ticket fields (show/hide) on the left of the header. Keep the ticket number and Full Auto toggle in the header.
- Group Run, Go to tab, and Delete ticket on the right of the header. Remove their footer copies.
- Give the trash icon the same visible button shape, height, and focus treatment as its neighbors. Retain the danger styling, Delete ticket accessible name, and confirmation flow.
- Show Created and Updated once at the bottom of the modal, outside collapsible sections. Preserve the current date and time formatting and omit Updated when unavailable.
- Preserve visibility rules, disabled and running states, tooltips, keyboard operation, and action handlers. The fields menu must open within view. Check normal, narrow, and expanded layouts for clipping or overlap and keep fullscreen hidden in graph view.

## Out of scope
- Changes to agent execution, tab navigation, cloning, deletion semantics, field preferences, or timestamp storage.
- Moving Cancel, Done, Resume, Kill agent, or the agent status. Changes to the new-ticket dialog or board cards.',
updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), lane_id='prd'
WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0' AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=314 AND lane_id='idea' AND updated_at='2026-12-26T21:32:07.771Z' AND branch_name='t314-ticket-modal-updates' AND worktree_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t314'
RETURNING number,title,lane_id,branch_name,worktree_path,length(description),updated_at;
```

## 2026-12-26 — ticket #314 PRD to Design
```sql
SELECT * FROM tickets WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, substr(description,-500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (308,309);
SELECT description FROM tickets WHERE number=309 AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
UPDATE tickets SET description = description || char(10,10) || '---' || char(10) || 'PRD file: docs/prd/t314-ticket-modal-updates.md (committed on the branch)' || char(10,10) || CAST(readfile('docs/prd/t314-ticket-modal-updates.md') AS TEXT), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0' AND lane_id='prd';
UPDATE tickets SET move_to_lane_id = '85cbe823-60ff-4ab2-9268-6e025800da00', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = '5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0' AND lane_id = 'prd';
UPDATE tickets SET lane_id = '85cbe823-60ff-4ab2-9268-6e025800da00', move_to_lane_id = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = '5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0' AND lane_id = 'prd';
SELECT lane_id,move_to_lane_id,typeof(description),length(description),branch_name,worktree_path FROM tickets WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #314 Design to In Development
```sql
SELECT lane_id,move_to_lane_id,move_on_complete,images_json,checklist_json,updated_at FROM tickets WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0';
SELECT id,name,position,substr(next_lane_id,1,60) FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number,images_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND images_json LIKE '%Design 1.png%' ORDER BY number DESC LIMIT 2;
SELECT next_lane_rules_json, waits_for_pull_request_merge FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='85cbe823-60ff-4ab2-9268-6e025800da00';
UPDATE tickets SET images_json=json_insert(COALESCE(NULLIF(images_json,''),'[]'),'$[#]','<attachments>/5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0/<uuid>/Design 1.png'), description=description||char(10,10)||'---'||char(10)||'Design pass (replaces the Design section above)'||char(10,10)||CAST(readfile('<scratchpad>/design.md') AS TEXT), updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00' RETURNING images_json,typeof(description),length(description);
UPDATE tickets SET lane_id='in-development', move_to_lane_id=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00' RETURNING lane_id;
```

## 2026-12-26 — Ticket #315 · Idea to PRD
Live database `~/Library/Application Support/Project999/project999.sqlite`

```sql
SELECT number, title, lane_id, description, branch_name, worktree_path, full_auto, updated_at FROM tickets WHERE id='59b4a1c8-763c-463b-b5d7-608dfcebeb2b';
SELECT id, name, position, full_auto FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets
SET description='## Context
The ticket button shows the saved Full auto setting, but automation currently runs when either the lane or the ticket is on. Turning a ticket off in an enabled lane therefore has no effect. Use the creation lane as a one-time default so the button reliably predicts how the next run will behave.

## Acceptance criteria
- Create a ticket without an explicit Full auto value in an enabled lane and verify its button starts on. Repeat in a disabled lane and verify it starts off. Default to off when the lane has no setting.
- Save an explicit ticket value even when it differs from the creation lane. Changing the ticket button affects only that ticket.
- With the lane on and the ticket off, omit Full auto instructions and skip Full auto handoffs. With the lane off and the ticket on, include those instructions and allow otherwise eligible handoffs. When both agree, use their shared value.
- Use the same saved value for the button, agent prompts, orchestrator decisions and automatic handoffs. Verify both override directions after reopening the app.
- Moving a ticket or changing lane settings leaves its saved value intact. New tickets use the latest lane default. Honor existing saved values, including off.

## Out of scope
- Rewriting existing ticket settings or adding a third button state.
- Changing agent selection, move rules or other prerequisites for automatic runs.',
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    lane_id='prd'
WHERE id='59b4a1c8-763c-463b-b5d7-608dfcebeb2b' AND number=315
  AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app'
  AND lane_id='idea' AND updated_at='2026-12-26T21:32:07.771Z'
RETURNING number, lane_id, branch_name, worktree_path, length(description);
```

## 2026-12-26 — Ticket #315 · PRD to Design
Live database `~/Library/Application Support/Project999/project999.sqlite`. `append.md` held the PRD summary, branch/worktree and open questions sections now at the end of the ticket description.

```sql
SELECT * FROM tickets WHERE id='59b4a1c8-763c-463b-b5d7-608dfcebeb2b';
SELECT id,name,full_auto,next_lane_id FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT t.lane_id, l.full_auto, t.full_auto, count(*) FROM tickets t LEFT JOIN swim_lanes l ON l.project_path=t.project_path AND l.id=t.lane_id WHERE t.project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' GROUP BY 1,2,3;
SELECT number,lane_id,description LIKE '%docs/prd%' , substr(description,-700) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (308,309);
UPDATE tickets SET move_to_lane_id = '85cbe823-60ff-4ab2-9268-6e025800da00', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = '59b4a1c8-763c-463b-b5d7-608dfcebeb2b' AND lane_id = 'prd';
UPDATE tickets SET description = description || CAST(readfile('append.md') AS TEXT), lane_id = '85cbe823-60ff-4ab2-9268-6e025800da00', move_to_lane_id = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = '59b4a1c8-763c-463b-b5d7-608dfcebeb2b' AND lane_id = 'prd' RETURNING number, lane_id, typeof(description), length(description);
PRAGMA integrity_check;
SELECT number, lane_id, move_to_lane_id, branch_name, worktree_path FROM tickets WHERE id='59b4a1c8-763c-463b-b5d7-608dfcebeb2b';
```

## 2026-12-26 — Ticket #315 · Design to In Development
Live database `~/Library/Application Support/Project999/project999.sqlite`. `append.md` held the Design section now at the end of the ticket description.

```sql
SELECT number,lane_id,images_json FROM tickets WHERE images_json LIKE '%Design 1%' AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY number DESC LIMIT 2;
SELECT lane_id,full_auto,move_to_lane_id,next_lane_rules_json,images_json,updated_at FROM tickets WHERE id='59b4a1c8-763c-463b-b5d7-608dfcebeb2b';
SELECT id,name,full_auto,next_lane_id,next_lane_rules_json FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET images_json = json_array('/Users/nicktag/Library/Application Support/Project999/attachments/59b4a1c8-763c-463b-b5d7-608dfcebeb2b/ea49cbc9-e83d-4c97-ac36-ffddca818948/Design 1.png'), description = description || CAST(readfile('append.md') AS TEXT), lane_id = 'in-development', move_to_lane_id = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = '59b4a1c8-763c-463b-b5d7-608dfcebeb2b' AND project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id = '85cbe823-60ff-4ab2-9268-6e025800da00' AND images_json IS NULL RETURNING number, lane_id, images_json, typeof(description);
```

## 2026-12-26 — ticket #310 Idea (session c8578033)
```sql
-- Project999/project999.sqlite
SELECT * FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t310-description.md') AS TEXT), lane_id='prd', move_to_lane_id=NULL, updated_at='<now>' WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8' AND lane_id='idea';
SELECT lane_id,move_to_lane_id,typeof(description),length(description),branch_name,worktree_path FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #310 Product Requirements Document (session 770ae9bf)
```sql
-- Project999/project999.sqlite
.schema tickets
SELECT * FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
SELECT id,name,position FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, substr(description, instr(description,'PRD')-60, 200) FROM tickets WHERE project_path LIKE '%ProjectTracker/electron-app' AND description LIKE '%docs/prd/%' ORDER BY number DESC LIMIT 2;
SELECT name FROM sqlite_master WHERE type='table';
.schema swim_lanes
.schema workflows
SELECT * FROM workflows WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' LIMIT 5;
SELECT next_lane_id,length(next_lane_id) FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND id='prd';
SELECT agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=309;
.backup '<scratchpad>/db-backup.sqlite'
SELECT description FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t310-description.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at='<now>' WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8' AND lane_id='prd';
UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', move_to_lane_id=NULL, updated_at='<now>' WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8' AND lane_id='prd';
SELECT lane_id,move_to_lane_id,typeof(description),length(description),branch_name,worktree_path FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #310 Design (session 12ebbee7)
```sql
-- Project999/project999.sqlite
.schema tickets
.schema swim_lanes
SELECT number,lane_id,images_json,external_links_json FROM tickets WHERE images_json LIKE '%Design 1%' ORDER BY number DESC LIMIT 3;
SELECT lane_id,move_to_lane_id,images_json,external_links_json,move_rules,next_lane_rules_json,full_auto,typeof(description),agent_run_json FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
SELECT id,name,position,next_lane_id,next_lane_rules_json,substr(agent_prompt,1,600) FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
SELECT description FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
UPDATE tickets SET images_json=json_insert(COALESCE(images_json,'[]'),'$[#]','<attachments>/b7cb8819-13bc-4910-8db7-7315165e36e8/cab35f9b-5ffa-424e-8e9d-72faa060a09e/Design 1.png'), description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), updated_at='<now>' WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';
SELECT changes();
SELECT lane_id,images_json,typeof(images_json),typeof(description),length(description) FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
PRAGMA integrity_check;
-- Move Design → In Development
UPDATE tickets SET lane_id='in-development', move_to_lane_id=NULL, updated_at='<now>' WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00';
SELECT changes();
SELECT lane_id,move_to_lane_id FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #310 In Development (session 694b1dd1)
```sql
-- Project999/project999.sqlite
SELECT lane_id,move_to_lane_id,pull_request_url,checklist_json,full_auto,typeof(description) FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
SELECT id,name,next_lane_id FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
.backup '<scratchpad>/db-backup.sqlite'
-- Move In Development → Merge Request Review
UPDATE tickets SET lane_id='in-pr', move_to_lane_id=NULL, pull_request_url='<pr-url>', updated_at='<now>' WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8' AND lane_id='in-development';
SELECT changes();
SELECT lane_id,move_to_lane_id,pull_request_url FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #310 Merge Request Review (session 2a0c6715)
```sql
-- Project999/project999.sqlite
SELECT number,lane_id,move_to_lane_id,pull_request_url,full_auto,agent_run_json,checklist_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=310;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
-- Isolated test-app copy
SELECT path FROM projects;
SELECT project_path,id,name FROM workflows;
SELECT id,name,length(lanes_json) FROM workflows WHERE project_path LIKE '%test-board';
-- Before merge
SELECT lane_id,agent_run_json FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
-- Move Merge Request Review → Release (in-dev) after merge
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-dev', move_to_lane_id=NULL, updated_at='<now>' WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8' AND lane_id='in-pr';
SELECT changes();
SELECT lane_id,move_to_lane_id FROM tickets WHERE id='b7cb8819-13bc-4910-8db7-7315165e36e8';
PRAGMA integrity_check;
```

## 2026-12-26 — ticket #314 In Development to Merge Request Review
```sql
-- isolated test-app copy only (pt-test-app-*/userdata/project999.sqlite)
SELECT group_concat(name) FROM pragma_table_info('tickets') WHERE name LIKE '%agent%';
UPDATE tickets SET agent_run_json=json_set(agent_run_json,'$.tabTitle','t314-no-such-tab-probe') WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0' RETURNING json_extract(agent_run_json,'$.terminalId'), json_extract(agent_run_json,'$.tabTitle');
-- Project999/project999.sqlite
SELECT lane_id, move_to_lane_id, pull_request_url FROM tickets WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0';
SELECT id, name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET description = description || char(10,10) || '---' || char(10) || '<trash top-left correction + PR link>', pull_request_url = 'https://github.com/notTag/ProjectTrackerElectronApp/pull/348', lane_id = 'in-pr', move_to_lane_id = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = '5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0' AND project_path = '/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND lane_id = 'in-development' RETURNING lane_id, pull_request_url;
PRAGMA integrity_check;
```

## 2026-12-26 — Ticket #315 · New app query
`StateRepository.laneFullAuto`, run by `insertTicketRow` when a new ticket has no Full auto value.

```sql
SELECT full_auto FROM swim_lanes WHERE project_path = ? AND id = ?;
```

## 2026-12-26 — Ticket #315 · App check on an isolated copy
Throwaway `test-board` project in a scratch database copy, deleted afterwards.

```sql
UPDATE swim_lanes SET next_lane_id='prd' WHERE project_path='<scratch>/projects/test-board' AND id='idea';
UPDATE swim_lanes SET next_lane_id='in-production' WHERE project_path='<scratch>/projects/test-board' AND id='in-qa';
UPDATE tickets SET checklist_json='[{"text":"a","done":false}]' WHERE project_path='<scratch>/projects/test-board';
UPDATE tickets SET checklist_json='[{"text":"a","done":true}]' WHERE project_path='<scratch>/projects/test-board';
```

## 2026-12-26 — Ticket #315 · In Development to Merge Request Review
Live database `~/Library/Application Support/Project999/project999.sqlite`

```sql
SELECT id,name,full_auto FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT lane_id,full_auto,move_to_lane_id,checklist_json,next_lane_rules_json,branch_name,pull_request_url FROM tickets WHERE id='59b4a1c8-763c-463b-b5d7-608dfcebeb2b';
UPDATE tickets SET lane_id='in-pr', move_to_lane_id=NULL, pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/347', pull_request_state='open', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='59b4a1c8-763c-463b-b5d7-608dfcebeb2b' AND lane_id='in-development';
SELECT number,lane_id,move_to_lane_id,full_auto,pull_request_url FROM tickets WHERE id='59b4a1c8-763c-463b-b5d7-608dfcebeb2b';
PRAGMA integrity_check;
```

## 2026-12-26 — Ticket #315 · Merge Request Review
Live database `~/Library/Application Support/Project999/project999.sqlite`. `lane_id` `in-dev` is the lane now named "Release".

```sql
SELECT lane_id, agent_run_json FROM tickets WHERE id='59b4a1c8-763c-463b-b5d7-608dfcebeb2b';
PRAGMA table_info(tickets);
SELECT id,name,closes_ticket FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET lane_id='in-dev', move_to_lane_id=NULL, pull_request_state='merged', pull_request_merged_at='<mergedAt>', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='59b4a1c8-763c-463b-b5d7-608dfcebeb2b' AND lane_id='in-pr' RETURNING number, lane_id;
PRAGMA integrity_check;
```

App check on an isolated copy, deleted afterwards:

```sql
SELECT project_path,id,name,full_auto,next_lane_id FROM swim_lanes WHERE project_path LIKE '%/test-board' ORDER BY position;
SELECT title,lane_id,full_auto,ready_lane_id,checklist_json,agent_run_json FROM tickets WHERE project_path LIKE '%/test-board' ORDER BY number;
UPDATE swim_lanes SET next_lane_id='in-production' WHERE project_path LIKE '%/test-board' AND id IN ('prd','in-qa');
UPDATE tickets SET checklist_json='[{"text":"a","done":false}]' WHERE project_path LIKE '%/test-board';
UPDATE tickets SET checklist_json='[{"text":"a","done":true}]' WHERE project_path LIKE '%/test-board' AND (title LIKE 'A %' OR title LIKE 'Q %');
```

## 2026-12-26 — Ticket #316 · Idea
Live database `~/Library/Application Support/Project999/project999.sqlite`.

```sql
SELECT * FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=316;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, labels_json, substr(description,1,1500) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (314,315);
SELECT number,lane_id,branch_name FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=314;
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t316-description.md') AS TEXT), labels_json='["ui","ticket-modal"]', lane_id='prd', move_to_lane_id=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3' AND lane_id='idea' RETURNING number, lane_id, typeof(description), labels_json;
PRAGMA integrity_check;
SELECT labels_json FROM tickets WHERE labels_json<>'' AND labels_json IS NOT NULL AND id<>'25dca4bf-f4fa-43f5-b6f7-853cb20823d3' LIMIT 3;

## 2026-12-26 — Ticket #317 · Idea
Live database `~/Library/Application Support/Project999/project999.sqlite`.

```sql
SELECT * FROM tickets WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, lane_id, description, checklist_json, labels_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (306,315);
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t317-desc.md') AS TEXT), labels_json='["ui","lane-modal"]', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3' AND lane_id='idea' RETURNING number, length(description), labels_json;
UPDATE tickets SET lane_id='prd', move_to_lane_id=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3' AND lane_id='idea' RETURNING number, lane_id;
PRAGMA integrity_check;
```

## 2026-12-26 — Ticket #317 · Product Requirements Document
Live database `~/Library/Application Support/Project999/project999.sqlite`. `85cbe823-…` is the Design lane.

```sql
.schema tickets
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number,lane_id,move_to_lane_id,title,updated_at FROM tickets WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3';
SELECT move_on_complete, checklist_json, external_links_json, worktree_path, branch_name FROM tickets WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3';
SELECT number, substr(description, instr(description,'docs/prd/')-80, 200) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND description LIKE '%docs/prd/%' ORDER BY number DESC LIMIT 3;
UPDATE tickets SET description=description || <heading> || CAST(readfile('docs/prd/t317-swimlane-modal-updates.md') AS TEXT), move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3' AND lane_id='prd' RETURNING number, length(description), typeof(description), move_to_lane_id;
UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', move_to_lane_id=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3' AND lane_id='prd' RETURNING number, lane_id;
PRAGMA integrity_check;
```

## 2026-12-26 — Ticket #317 · Design
Live database `~/Library/Application Support/Project999/project999.sqlite`. `append.md` held the Design section now at the end of the ticket description.

```sql
SELECT number, images_json, substr(description, instr(description,'## Design')) FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number IN (310,315,306);
SELECT lane_id,full_auto,move_on_complete,move_to_lane_id,next_lane_rules_json,images_json,external_links_json,checklist_json,updated_at FROM tickets WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3';
SELECT id,name,full_auto,next_lane_id,next_lane_rules_json FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
UPDATE tickets SET images_json=json_array('/Users/nicktag/Library/Application Support/Project999/attachments/fe8b6133-6102-42bf-9d7e-579fde63dca3/04608c1e-0cb3-4c7b-ac8b-1ba1b15720b4/Design 1.png'), description=description || CAST(readfile('append.md') AS TEXT), updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00' AND images_json IS NULL RETURNING number, lane_id, images_json, typeof(description);
UPDATE tickets SET lane_id='in-development', move_to_lane_id=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00' RETURNING number, lane_id;
PRAGMA integrity_check;
```

## 2026-12-26 — Ticket #314 · Merge Request Review
Live database `~/Library/Application Support/Project999/project999.sqlite`. `lane_id` `in-dev` is the lane now named "Release".

```sql
SELECT lane_id, agent_run_json FROM tickets WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0';
SELECT * FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT name FROM pragma_table_info('tickets');
SELECT number,lane_id,pull_request_state,updated_at,full_auto,move_on_complete,move_to_lane_id FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND (number=314 OR updated_at>'2026-12-25') ORDER BY updated_at DESC LIMIT 20;
SELECT pull_request_url,move_rules,move_rules_passed_lane_id,next_lane_rules_json,checklist_json FROM tickets WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0';
UPDATE tickets SET lane_id='in-dev', move_to_lane_id=NULL, pull_request_state='merged', pull_request_merged_at='<mergedAt>', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0' AND lane_id='in-pr' RETURNING number, lane_id;
PRAGMA integrity_check;
```

App check on an isolated copy, deleted afterwards:

```sql
UPDATE tickets SET agent_run_json=json_set(agent_run_json,'$.tabTitle','t314-review-no-such-tab') WHERE id='5dc9e8b8-a8ce-434d-8bd2-267acf5b1db0' RETURNING number;
```

## 2026-12-26 — Ticket #316 · Product Requirements Document
Live database `~/Library/Application Support/Project999/project999.sqlite`.

```sql
PRAGMA table_info(tickets);
SELECT * FROM tickets WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3';
SELECT id,number,lane_id,title FROM tickets WHERE number IN (314,316) AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT branch_name,pull_request_url,description FROM tickets WHERE number=314 AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT substr(description,1,2500) FROM tickets WHERE number=315 AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT number, substr(images_json,1,500) FROM tickets WHERE number IN (314,315,310) AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT name FROM sqlite_master WHERE type='table';
SELECT description FROM tickets WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3';
UPDATE tickets SET description=CAST(readfile('<scratchpad>/t316-description.md') AS TEXT), updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3' AND lane_id='prd' RETURNING number, typeof(description), length(description);
UPDATE tickets SET move_to_lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3' AND lane_id='prd';
UPDATE tickets SET lane_id='85cbe823-60ff-4ab2-9268-6e025800da00', move_to_lane_id=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3' AND lane_id='prd' RETURNING number, lane_id;
PRAGMA integrity_check;
```

## 2026-12-26 — Ticket #316 · Design to In Development
Live database `~/Library/Application Support/Project999/project999.sqlite`. Stitch generation (project 11619235795664756494) timed out with no screen, so Design 1 is the HTML mock `Design/t316-sticky-ticket-header.html`.

```sql
SELECT lane_id,move_to_lane_id,full_auto,move_on_complete,images_json,checklist_json,next_lane_rules_json,move_rules FROM tickets WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3';
SELECT * FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number, substr(images_json,1,500) FROM tickets WHERE images_json LIKE '%Design %' ORDER BY updated_at DESC LIMIT 3;
SELECT number, substr(images_json,1,700) FROM tickets WHERE images_json LIKE '%Design%' ORDER BY updated_at DESC LIMIT 3;
SELECT position,id,name,next_lane_id,full_auto,substr(next_lane_rules_json,1,600) FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT substr(description,-2600) FROM tickets WHERE number=314 AND project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app';
SELECT description FROM tickets WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3';
UPDATE tickets SET images_json=json_insert(COALESCE(images_json,'[]'),'$[#]','<attachments>/25dca4bf-f4fa-43f5-b6f7-853cb20823d3/9631382a-fbd5-4d26-b7f7-5173b1b0f146/Design 1.png'), description=CAST(readfile('<scratchpad>/desc.md') AS TEXT), updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00' AND rtrim(description,char(10))=(SELECT rtrim(CAST(readfile('<scratchpad>/desc-old.md') AS TEXT),char(10))) RETURNING number, lane_id, images_json, typeof(description), length(description);
PRAGMA integrity_check;
UPDATE tickets SET lane_id='in-development', move_to_lane_id=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3' AND lane_id='85cbe823-60ff-4ab2-9268-6e025800da00' RETURNING number, lane_id;
PRAGMA integrity_check;
```

## 2026-12-26 — Ticket #316 · In Development
Isolated test copy only (`bun run test-app`), so Go to tab fails instead of focusing the real tab:

```sql
UPDATE tickets SET agent_run_json=json_set(agent_run_json,'$.tabTitle','t316-no-such-tab') WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3' RETURNING number, json_extract(agent_run_json,'$.terminalId');
```

Live database `~/Library/Application Support/Project999/project999.sqlite`.

```sql
SELECT number,length(description) l,lane_id,json_extract(agent_run_json,'$.tabTitle') FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND (number IN (314,316,317) OR l<150) ORDER BY l LIMIT 12;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT lane_id,move_to_lane_id,full_auto,pull_request_url,branch_name,checklist_json,next_lane_rules_json FROM tickets WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3';
UPDATE tickets SET lane_id='in-pr', move_to_lane_id=NULL, pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/350', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3' AND lane_id='in-development' RETURNING number, lane_id;
PRAGMA integrity_check;
```

## 2026-12-26 — Ticket #317 · In Development
Live database `~/Library/Application Support/Project999/project999.sqlite`.

```sql
SELECT id,name,next_lane_id,next_lane_rules_json FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT number,lane_id,move_to_lane_id,move_on_complete,pull_request_url,pull_request_state,checklist_json FROM tickets WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-pr', move_to_lane_id=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3' AND lane_id='in-development' RETURNING number, lane_id;
PRAGMA integrity_check;
```

App check on an isolated copy, deleted afterwards:

```sql
SELECT path FROM projects WHERE path LIKE '%test-board%';
SELECT sql FROM sqlite_master WHERE type='table' AND name LIKE '%store%';
UPDATE lane_store SET updated_at='2027-01-01T00:00:00.000Z' WHERE id=(SELECT store_entry_id FROM swim_lanes WHERE project_path='<test-board>' AND name='Idea');
UPDATE swim_lanes SET agent_prompt='local edit' WHERE project_path='<test-board>' AND name='Idea';
SELECT changes();
```

## 2026-12-26 — Ticket #317 · Merge Request Review
Live database `~/Library/Application Support/Project999/project999.sqlite`. `lane_id` `in-dev` is the lane now named "Release".

```sql
SELECT lane_id, move_to_lane_id, agent_run_json FROM tickets WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3';
SELECT name FROM pragma_table_info('tickets') WHERE name LIKE '%pr%' OR name LIKE '%url%' OR name LIKE '%link%';
SELECT id,name,closes_ticket FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT pull_request_url, external_links_json, move_on_complete, full_auto FROM tickets WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET pull_request_url='https://github.com/notTag/ProjectTrackerElectronApp/pull/349', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3' RETURNING number, pull_request_url;
UPDATE tickets SET lane_id='in-dev', move_to_lane_id=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='fe8b6133-6102-42bf-9d7e-579fde63dca3' AND lane_id='in-pr' RETURNING number, lane_id;
PRAGMA integrity_check;
```

App check on an isolated copy, deleted afterwards:

```sql
SELECT path FROM projects WHERE path LIKE '%test-board%';
SELECT id,name,project_path FROM swim_lanes WHERE project_path LIKE '%test-board%';
SELECT kind,path FROM user_paths;
SELECT sql FROM sqlite_master WHERE name LIKE 'lane_store%';
UPDATE lane_store SET updated_at='2027-01-01T00:00:00.000Z' WHERE id=(SELECT store_entry_id FROM swim_lanes WHERE project_path LIKE '%/test-board' AND name='Idea');
UPDATE swim_lanes SET agent_prompt='local edit' WHERE project_path LIKE '%/test-board' AND name='Idea';
SELECT agent_prompt FROM swim_lanes WHERE project_path LIKE '%/test-board' AND name='Idea';
```

## 2026-12-26 — Ticket #316 · Merge Request Review
Live database `~/Library/Application Support/Project999/project999.sqlite`. `lane_id` `in-dev` is the lane now named "Release".

```sql
SELECT id,lane_id,agent_run_json FROM tickets WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' AND number=316;
SELECT id,name FROM swim_lanes WHERE project_path='/Users/nicktag/Code/Projects/ProjectTracker/electron-app' ORDER BY position;
SELECT group_concat(name) FROM pragma_table_info('tickets');
SELECT lane_id,pull_request_url,json_extract(agent_run_json,'$.sessionId') FROM tickets WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3';
.backup '<scratchpad>/db-backup.sqlite'
UPDATE tickets SET lane_id='in-dev', move_to_lane_id=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3' AND lane_id='in-pr' RETURNING number, lane_id;
PRAGMA integrity_check;
```

App check on an isolated copy, deleted afterwards:

```sql
UPDATE tickets SET agent_run_json=json_set(agent_run_json,'$.tabTitle','t316-review-no-such-tab') WHERE id='25dca4bf-f4fa-43f5-b6f7-853cb20823d3' RETURNING number;
SELECT path FROM projects WHERE path LIKE '%test-board%';
```
