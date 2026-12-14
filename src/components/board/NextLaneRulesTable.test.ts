// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { NextLaneRule, SwimLane } from '@/shared/projectTypes'
import NextLaneRulesTable from './NextLaneRulesTable.vue'

const laneNamed = (id: string, name: string) => ({ id, name, agentPrompt: '', agentFilePath: '' }) as SwimLane
const lanes = [laneNamed('dev', 'Dev'), laneNamed('qa', 'QA')]

const mountTable = (rules?: NextLaneRule[], requiresRuleText = false) =>
  mount(NextLaneRulesTable, { props: { rules, lanes, requiresRuleText }, global: { stubs: { InfoTip: true } } })

const ruleFields = (table: ReturnType<typeof mountTable>) => table.findAll('.next-lane-rule textarea')
const laneSelects = (table: ReturnType<typeof mountTable>) => table.findAll('.next-lane-rule select')

describe('NextLaneRulesTable', () => {
  it('shows one empty rule row when there are no rules, without saving it', () => {
    const table = mountTable()
    expect(ruleFields(table)).toHaveLength(1)
    expect(table.emitted('update:rules')).toBeUndefined()
  })

  it('edits rule text in a textarea', () => {
    const [ruleField] = ruleFields(mountTable())
    expect(ruleField.element.tagName).toBe('TEXTAREA')
  })

  it('saves a single rule with no text as an unconditional Next Lane', async () => {
    const table = mountTable()
    await laneSelects(table)[0].setValue('dev')
    expect(table.emitted('update:rules')).toEqual([[[{ rule: '', laneId: 'dev' }]]])
  })

  it('needs rule text on every row once there is more than one rule', async () => {
    const table = mountTable([{ rule: '', laneId: 'dev' }])
    await table.get('.graph-rule-add').trigger('click')
    await laneSelects(table)[1].setValue('qa')
    expect(table.text()).toContain('Add a rule, or remove this row')
    expect(table.emitted('update:rules')).toBeUndefined()
  })

  it('refuses two rules that go to the same lane', async () => {
    const table = mountTable([{ rule: 'it is a bug', laneId: 'dev' }])
    await table.get('.graph-rule-add').trigger('click')
    await ruleFields(table)[1].setValue('it is urgent')
    await ruleFields(table)[1].trigger('change')
    await laneSelects(table)[1].setValue('dev')
    expect(table.text()).toContain('Another rule already goes to Dev')
    expect(table.emitted('update:rules')).toBeUndefined()
  })

  it('asks for a lane when a rule has text', async () => {
    const table = mountTable()
    await ruleFields(table)[0].setValue('it is a bug')
    await ruleFields(table)[0].trigger('change')
    expect(table.text()).toContain('Pick a Next Lane')
    expect(table.emitted('update:rules')).toBeUndefined()
  })

  it('needs rule text even on a single rule when the table requires it', async () => {
    const table = mountTable(undefined, true)
    await laneSelects(table)[0].setValue('dev')
    expect(table.text()).toContain('Add a rule, or remove this row')
    expect(table.emitted('update:rules')).toBeUndefined()
  })

  it('keeps an unsaved row when the same rules arrive again', async () => {
    const stored = [{ rule: 'it is a bug', laneId: 'dev' }]
    const table = mountTable(stored)
    await table.get('.graph-rule-add').trigger('click')
    await ruleFields(table)[1].setValue('it is urgent')
    await ruleFields(table)[1].trigger('change')
    await table.setProps({ rules: stored.map((row) => ({ ...row })) })
    expect(ruleFields(table)).toHaveLength(2)
    expect(table.text()).toContain('Pick a Next Lane')
  })

  it('saves valid rules and ignores the empty placeholder row', async () => {
    const table = mountTable([{ rule: 'it is a bug', laneId: 'dev' }])
    await table.get('.graph-rule-add').trigger('click')
    expect(table.emitted('update:rules')).toBeUndefined()
    await ruleFields(table)[1].setValue('it is urgent')
    await ruleFields(table)[1].trigger('change')
    await laneSelects(table)[1].setValue('qa')
    expect(table.emitted('update:rules')?.at(-1)).toEqual([
      [
        { rule: 'it is a bug', laneId: 'dev' },
        { rule: 'it is urgent', laneId: 'qa' }
      ]
    ])
  })
})
