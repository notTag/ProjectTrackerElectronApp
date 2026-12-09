// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { ProjectBoard, Ticket, WorkflowMoveSplit, WorkflowSummary } from '@/shared/projectTypes'
import WorkflowMoveDialog from './WorkflowMoveDialog.vue'

const ship: WorkflowSummary = {
  id: 'ship',
  name: 'Ship',
  lanes: [
    { id: 'qa', name: 'QA' },
    { id: 'prod', name: 'Prod' }
  ],
  unsaved: false
}
const build: WorkflowSummary = { id: 'build', name: 'Build', lanes: [], unsaved: false }
const board = { lanes: [], tickets: [], workflows: [build, ship], activeWorkflowId: 'build' } as unknown as ProjectBoard
const ticket = (number: number) => ({ id: `t${number}`, number }) as Ticket

const mountDialog = (tickets: Ticket[], skipped: WorkflowMoveSplit['skipped'] = []) =>
  mount(WorkflowMoveDialog, { props: { board, workflow: ship, tickets, skipped } })

describe('WorkflowMoveDialog', () => {
  it('names the ticket when moving one', () => {
    expect(mountDialog([ticket(12)]).get('h2').text()).toBe('Move #12 to Ship?')
  })

  it('counts every picked ticket when moving several, skipped ones included', () => {
    const dialog = mountDialog([ticket(1), ticket(2)], [{ ticket: ticket(3), reason: 'agentRunning' }])
    expect(dialog.get('h2').text()).toBe('Move 3 tickets to Ship?')
  })

  it('summarizes the skips by reason', () => {
    const skipped: WorkflowMoveSplit['skipped'] = [
      { ticket: ticket(2), reason: 'holdsTicketLane' },
      { ticket: ticket(3), reason: 'agentRunning' }
    ]
    const summary = mountDialog([ticket(1)], skipped).get('.workflow-move-skips').text()
    expect(summary).toBe('2 skipped: 1 already in this workflow, 1 agent running')
  })

  it('confirms with the first lane by default', async () => {
    const dialog = mountDialog([ticket(1)])
    await dialog.findAll('button')[1].trigger('click')
    expect(dialog.emitted('confirm')).toEqual([['qa']])
  })

  it('disables Move when every ticket is skipped', () => {
    const dialog = mountDialog([], [{ ticket: ticket(1), reason: 'holdsTicketLane' }])
    expect(dialog.findAll('button')[1].attributes('disabled')).toBeDefined()
  })
})
