import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'

import PromptRulesEditor from './PromptRulesEditor.vue'
import PromptViewToggle from './PromptViewToggle.vue'

const renderEditor = (prompt: string) => {
  const app = createSSRApp({ render: () => h(PromptRulesEditor, { prompt, label: 'Agent prompt' }) })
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

  it('says so when the prompt has no rules', async () => {
    const html = await renderEditor('   ')

    expect(html).toContain('No rules yet')
    expect(html).not.toContain('Reorder rule')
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
