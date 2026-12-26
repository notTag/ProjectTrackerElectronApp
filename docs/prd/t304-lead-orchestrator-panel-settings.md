# #304: File, poll, agent and model settings for the Lead orchestrator

PRD needed: yes (new stored settings, launch behavior and prompt changes).
Design: done. Next lane: In Development.

## What
Four fields at the bottom of Settings → Board Settings → 🧭 Lead Orchestrator: **Agent Orchestrator markdown file**, **Poll (minutes)**, **Agent**, **Model**. They are the lane modal's orchestrator fields, saved per board for the Lead.

## Who
Anyone running a Lead orchestrator on a board.

## Problem
The Lead has only a prompt. Its poll interval is buried in prompt text, it can't take a context file, and it always runs on whatever agent and model the Auto Run dialog's Orchestrator column holds for that run. Lane orchestrators already have all four settings.

## How it works

### Panel
Order: existing content (prompt, launch note, Reset to default, headless status), then:
1. Agent Orchestrator markdown file, with the ⓘ tip and the "Must end in .md or .txt" error.
2. One row, wrapping when narrow: Poll (minutes), Agent, Model.

- Same controls, labels, styling and accessibility as `LaneSettingsModal.vue`. The poll tooltip says "Lead orchestrator" and "lane orchestrators" where the lane's says "Orchestrator agent" and "ticket agents".
- Each change saves at once, like the lane fields. There is no Save button.
- **Reset to default** still resets the prompt only.
- Changing Agent clears Model.
- With Agent on "Same as ticket agent", the Model list shows the models of the board's default orchestrator agent (Auto Run defaults: orchestrator agent, else ticket agent). Picking a model then also sets Agent to that agent, so a model never reaches a CLI that can't run it. The lane modal pins its ticket agent for the same reason.

### Launch
Settings apply to the next Lead launch. A running Lead is not changed.

| Setting | Unset | Set |
|---|---|---|
| Markdown file | Nothing added; no file is read | Text added to the Lead prompt under the usual "Additional context (from <path>):" header |
| Poll | 2 minutes, active | N → "On start, then every N minutes (sleep N×60)". ∞ → check once, then wait for a message from a lane orchestrator or the user |
| Agent | Dialog's Orchestrator column agent and model | This agent. Blank Model → its CLI default |
| Model | See Agent | This model |

- Machine and shell still come from the dialog.
- A missing, unreadable, empty or wrong-type file is skipped and the Lead still launches, as for lanes.

**Prompt order:** identity, saved prompt, markdown file, board context, poll step, safety rules. The app's safety rules stay last because they override what is above them, and that must include the file.

**The stepper owns the interval.** The default Lead prompt says "every 5 minutes (sleep 300)", and customized prompts copied from it say the same (this repo's board does).
- Remove the interval from `DEFAULT_LEAD_ORCHESTRATOR_PROMPT`: "At each check, read the board state and …".
- The poll step says it replaces any other polling interval in the prompt. Saved custom prompts are not edited.
- Effect: boards that never touch the stepper go from 5 to 2 minutes, which follows from the ticket's "defaults match a new lane".

### Auto Run dialog (behavior and text only, same layout)
- The hint "Uses the Orchestrator agent, model and machine." is wrong once the Lead has its own agent or model. In that case it names them and says they come from Settings → Lead Orchestrator; the machine is still the column's.
- Headless: the box is also locked when the Lead's own agent can't run in the background, with a text reason pointing to Settings → Lead Orchestrator. The existing rule (a messageable agent in the Orchestrator column) stays.

## Acceptance criteria
- [ ] The four fields show at the bottom of the panel in the order above and match the lane modal's look, labels, keyboard use and screen-reader text.
- [ ] Values persist per board across restarts and reach other members of a synced board. A second board is unaffected.
- [ ] An existing database opens unchanged; its boards show: empty file, 2 minutes, "Same as ticket agent", empty model.
- [ ] − from 1 shows ∞; + from ∞ gives 1. Fast clicks each count. Typing 0, a fraction or text restores the last value.
- [ ] A valid file's text is in the next Lead prompt, before the safety rules. With a blank path, no file text is added, including the launching lane's own orchestrator file.
- [ ] The Lead prompt has the stepper's interval, or the check-once text for ∞. The default prompt has no interval of its own.
- [ ] Lead Agent and Model win when set; when unset, launches use the same agent and model as today. True for terminal and Headless runs.
- [ ] Changing the Lead's settings does not change the lane orchestrator started in the same run.
- [ ] Changing Agent clears Model. Picking a model with no Agent sets the Agent.
- [ ] The dialog hint and Headless lock match the agent the Lead will use.
- [ ] Unit tests: file text and its position, poll step (N and ∞), agent/model fallback, saved values and defaults on an older database, payload validation, panel saves.
- [ ] `feature-map.md` 3.5a Lead orchestrator entry updated, with no ticket numbers. New queries logged in `docs/dbQueryList.md`.

## Implementation notes
- **Schema** (`electron/storage/schema.ts` additive columns on `projects`): `lead_orchestrator_file_path TEXT NOT NULL DEFAULT ''`, `lead_orchestrator_poll_minutes INTEGER NOT NULL DEFAULT 2`, `lead_orchestrator_poll_active INTEGER NOT NULL DEFAULT 1`, `lead_orchestrator_agent_id TEXT`, `lead_orchestrator_model TEXT NOT NULL DEFAULT ''`.
- **Read:** `stateRepository.ts` loads the Lead prompt only `WHERE lead_orchestrator_prompt IS NOT NULL`. The new fields must load for boards whose prompt is NULL.
- **Write:** one partial-patch call for all five fields, following the `setLeadOrchestratorPrompt` path (repository, IPC handler, `preload.cts`, `bridgeApi.ts`, `project999Api.ts`, `webBridge.ts`, store). Validate the patch in the handler.
- **Poll clicks:** compute the step inside the queued write, as `stepOrchestratorPoll` does. Computing it from the rendered value loses fast clicks.
- **Reuse:** store the settings on the board under the lane's field names (`orchestratorFilePath`, `orchestratorPollMinutes`, …), so the poll helpers and `orchestratorAgentChoice` work once their parameter types are narrowed to the fields they read. Lead choice = `orchestratorAgentChoice(leadSettings, <column choice>, agents)`.
- **Poll wording:** `orchestratorPollStep` ends its ∞ text with "a message from a ticket agent"; the Lead needs its own words.
- **Blank path trap:** `resolveAgentMarkdownPath` turns a blank path into a lane's default file. Skip the read when the Lead's path is blank.
- **Shared context trap:** `BoardView.vue` passes the lane's `orchestratorContext`, including the lane file in `additionalContext`, to the Lead builders. Replace it with the Lead's file at both call sites (terminal and Headless).
- **File tokens:** `{{tokens}}` in the Lead's file are left as typed, as in the Lead prompt.
- **CSS:** the equal-width row rule is scoped to `.lane-modal .field-row > *` (`ticket-modal.css`); extend that selector to the panel.

## Design (Design 1: `Design/t304-lead-orchestrator-settings.html`, attached to the ticket as "Design 1")
Stitch generation (project 11619235795664756494) timed out with no screen, so Design 1 is an HTML mock on the app's real CSS. The mock's `<style>` block marks the new CSS. Paths, agents and models in it are sample data. Where this section differs from the text above, this section wins.

**Panel**
- After the headless status: `<hr>`, then `<p class="eyebrow">Launch settings</p>`, then a `field-hint`: `Used the next time a Lead starts. One that is already running keeps its settings.` Then the four fields. The heading is needed because `--color-border` equals the panel body color in Solarized Light, so the line alone can't be seen there.
- At the default 688px panel, Poll, Agent and Model share one row. At the 480px minimum they stack, one per row. Both come from the existing 140px minimum width; no breakpoint.
- CSS: add `.lead-orchestrator-settings label` to the `.lane-modal label` rule and `.lead-orchestrator-settings .field-row > *` to the `.lane-modal .field-row > *` rule, both in `ticket-modal.css`. Without the first, labels sit inline with their inputs. The prompt's own label is a `<span>`, so it does not change.
- Ids start with `lead-orchestrator-` (`lead-orchestrator-file`, `lead-orchestrator-poll-minutes`, …). Settings can be open over the lane modal, so reusing the lane ids would duplicate them.
- Markdown file tip and placeholder: same as the lane modal. Error: same text, plus `aria-invalid` and `aria-describedby` on the input so it is announced.
- Poll tooltip: `The Lead orchestrator will poll lane orchestrators every N minutes.` / `The Lead orchestrator never polls: it waits for messages from the lane orchestrators.` Accessible names: `Decrease Lead orchestrator poll`, `Increase Lead orchestrator poll`, `Lead orchestrator never polls`.
- Model placeholder: `Same as ticket model`, or `CLI default` when Agent is set.
- No motion.

**Auto Run dialog text**
| Case | Hint under "Start a Lead orchestrator" |
|---|---|
| Lead has its own agent | `One board-wide session that watches every lane orchestrator. Runs <agent> (<model>) on the Orchestrator machine. Agent, model and prompt: Settings → Lead Orchestrator.` |
| Same, blank model | `… Runs <agent> on the Orchestrator machine. …` |
| Same, orchestrator-only dialog | `… Runs <agent> (<model>) on the machine above. …` |
| Headless, Lead's agent can't run in the background (box disabled) | `Headless needs a Lead agent that can be messaged, and <agent> can't be. Change it in Settings → Lead Orchestrator → Agent.` |
| Lead has no agent of its own | unchanged |

- Hint order: already running, then the existing Orchestrator column rule, then the Lead agent rule. Point the box's `aria-describedby` at the hint.

**Seen in the mock, not part of this ticket:** muted text on the settings panel body is low contrast in Solarized Light.

## Out of scope
- Machine setting for the Lead.
- Lane orchestrator fields and Auto Run dialog layout.
- Changing a running Lead.
- Starting a Headless Lead when the Orchestrator column has no messageable agent.

## Open questions
None
