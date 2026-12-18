// @vitest-environment happy-dom
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import PromptRulesEditor from './PromptRulesEditor.vue'
import PromptViewToggle from './PromptViewToggle.vue'

const renderEditor = (prompt: string, globalRules: string[] = []) => {
  const app = createSSRApp({ render: () => h(PromptRulesEditor, { prompt, label: 'Agent prompt', globalRules }) })
  return renderToString(app)
}

const renderToggle = (view: 'text' | 'rules') => {
  const app = createSSRApp({ render: () => h(PromptViewToggle, { modelValue: view, label: 'Agent prompt' }) })
  return renderToString(app)
}

describe('PromptRulesEditor', () => {
  it('renders one reorderable, deletable row per rule', async () => {
    const html = await renderEditor('- first\n- second\n  indented detail')

    expect(html).toContain('aria-label="Agent prompt rule 1"')
    expect(html).toContain('aria-label="Agent prompt rule 2"')
    expect(html).toContain('second\n  indented detail')
    expect(html).toContain('aria-label="Reorder rule 2"')
    expect(html).toContain('aria-label="Delete rule 2"')
    expect(html).toContain('+ Add rule')
    expect(html).not.toContain('No rules yet')
  })

  it('lists global rules first with a pressed globe, then lane rules with an unpressed one', async () => {
    const html = await renderEditor('- lane rule', ['global rule'])

    expect(html.indexOf('global rule')).toBeLessThan(html.indexOf('lane rule'))
    expect(html).toContain('Global · all lanes')
    expect(html).toContain('This lane')
    expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="Make rule 1 lane-only"/)
    expect(html).toMatch(/aria-pressed="false"[^>]*aria-label="Make rule 2 global"/)
  })

  it('shows no group labels without global rules', async () => {
    const html = await renderEditor('- lane rule')

    expect(html).not.toContain('This lane')
    expect(html).toContain('aria-label="Make rule 1 global"')
  })

  it('says so when the prompt has no rules', async () => {
    const html = await renderEditor('   ')

    expect(html).toContain('No rules yet')
    expect(html).not.toContain('Reorder rule')
  })
})

describe('PromptRulesEditor global rules', () => {
  const mountEditor = () => mount(PromptRulesEditor, { props: { prompt: '- lane rule', label: 'Agent prompt', globalRules: ['global rule'] } })

  it('moves a lane rule into the global list when its globe is pressed', async () => {
    const editor = mountEditor()
    await editor.get('[aria-label="Make rule 2 global"]').trigger('click')
    expect(editor.emitted('save')).toEqual([['']])
    expect(editor.emitted('saveGlobal')).toEqual([[['global rule', 'lane rule']]])
  })

  it('moves a global rule into this lane when its globe is released', async () => {
    const editor = mountEditor()
    await editor.get('[aria-label="Make rule 1 lane-only"]').trigger('click')
    expect(editor.emitted('save')).toEqual([['- global rule\n- lane rule']])
    expect(editor.emitted('saveGlobal')).toEqual([[[]]])
  })

  it('saves a global rule still being typed when the editor closes', async () => {
    const savedGlobalRules: string[][] = []
    const editor = mount(PromptRulesEditor, {
      props: { prompt: '- lane rule', label: 'Agent prompt', globalRules: ['global rule'], onSaveGlobal: (rules: string[]) => savedGlobalRules.push(rules) }
    })
    const globalRuleField = editor.get<HTMLTextAreaElement>('[aria-label="Agent prompt rule 1"]')
    globalRuleField.element.value = 'global rule, edited'
    await globalRuleField.trigger('input')
    expect(editor.emitted('draft')).toBeUndefined()
    editor.unmount()
    expect(savedGlobalRules).toEqual([['global rule, edited']])
  })

  it('keeps a global edit when another global change follows before props refresh', async () => {
    const editor = mount(PromptRulesEditor, { props: { prompt: '', label: 'Agent prompt', globalRules: ['A', 'B'] } })
    const firstRuleField = editor.get<HTMLTextAreaElement>('[aria-label="Agent prompt rule 1"]')
    firstRuleField.element.value = 'A2'
    await firstRuleField.trigger('change')
    await editor.get('[aria-label="Delete rule 2"]').trigger('click')
    expect(editor.emitted('saveGlobal')).toEqual([[['A2', 'B']], [['A2']]])
  })

  it('drops a typed-then-reverted global edit instead of overwriting later changes on close', async () => {
    const savedGlobalRules: string[][] = []
    const editor = mount(PromptRulesEditor, {
      props: { prompt: '- lane rule', label: 'Agent prompt', globalRules: ['global rule'], onSaveGlobal: (rules: string[]) => savedGlobalRules.push(rules) }
    })
    const globalRuleField = editor.get<HTMLTextAreaElement>('[aria-label="Agent prompt rule 1"]')
    globalRuleField.element.value = 'global rule'
    await globalRuleField.trigger('input')
    await editor.get('[aria-label="Make rule 2 global"]').trigger('click')
    editor.unmount()
    expect(savedGlobalRules).toEqual([['global rule', 'lane rule']])
  })
})

describe('PromptViewToggle', () => {
  it('marks only the current view as pressed', async () => {
    const html = await renderToggle('rules')

    const toggleButtonMatches = [...html.matchAll(/aria-pressed="(true|false)"[^>]*>(\w+)</g)]
    const pressedEntries = toggleButtonMatches.map(([, pressed, name]) => [name, pressed])
    const pressedByName = Object.fromEntries(pressedEntries)
    expect(pressedByName).toEqual({ Text: 'false', Rules: 'true' })
    expect(html).toContain('aria-label="Agent prompt view"')
  })
})
