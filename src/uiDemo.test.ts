import { describe, expect, it } from 'vitest'

import { UI_DEMO_CONTROLS, clampValue, defaultUiDemoValues, normalizeUiDemoValues, toCssValue } from './uiDemo'

const control = (key: string) => UI_DEMO_CONTROLS.find((candidate) => candidate.key === key)!

describe('uiDemo', () => {
  it('clamps range values and falls back to the default on junk', () => {
    const laneRadius = control('laneRadius')
    expect(clampValue(laneRadius, 99)).toBe(24)
    expect(clampValue(laneRadius, -5)).toBe(0)
    expect(clampValue(laneRadius, '12.6')).toBe(13)
    expect(clampValue(laneRadius, 'abc')).toBe(8)
    expect(clampValue(laneRadius, undefined)).toBe(8)
    expect(clampValue(laneRadius, '')).toBe(8)
  })

  it('clamps lane hover grow to a 0-25 unitless integer, default 5', () => {
    const hoverGrow = control('laneHoverGrow')
    expect(hoverGrow.cssVar).toBe('--ui-lane-hover-grow')
    expect(clampValue(hoverGrow, undefined)).toBe(5)
    expect(clampValue(hoverGrow, 40)).toBe(25)
    expect(clampValue(hoverGrow, -3)).toBe(0)
    expect(clampValue(hoverGrow, '7.4')).toBe(7)
    expect(toCssValue(hoverGrow, 10)).toBe('10')
  })

  it('clamps ticket hover grow to a 0-25 unitless integer, default 5, right after lane hover grow', () => {
    const cardHoverGrow = control('cardHoverGrow')
    expect(cardHoverGrow.cssVar).toBe('--ui-card-hover-grow')
    expect(clampValue(cardHoverGrow, undefined)).toBe(5)
    expect(clampValue(cardHoverGrow, 40)).toBe(25)
    expect(clampValue(cardHoverGrow, -3)).toBe(0)
    expect(toCssValue(cardHoverGrow, 0)).toBe('0')
    const keys = UI_DEMO_CONTROLS.map((candidate) => candidate.key)
    expect(keys.indexOf('cardHoverGrow')).toBe(keys.indexOf('laneHoverGrow') + 1)
  })

  it('rejects choices outside the allowed set', () => {
    const textAlign = control('cardTextAlign')
    expect(clampValue(textAlign, 'center')).toBe('center')
    expect(clampValue(textAlign, 'justify')).toBe('left')
  })

  it('maps each control to one --ui-* var with the right CSS value', () => {
    expect(control('cardRadius').cssVar).toBe('--ui-radius-card')
    expect(toCssValue(control('cardRadius'), 6)).toBe('6px')
    expect(control('modalAlpha').cssVar).toBe('--ui-alpha-modal')
    expect(toCssValue(control('modalAlpha'), 50)).toBe('50')
    expect(control('cardAlignItems').cssVar).toBe('--ui-card-align-items')
    expect(toCssValue(control('cardAlignItems'), 'end')).toBe('end')
    const cssVars = UI_DEMO_CONTROLS.map((candidate) => candidate.cssVar)
    expect(new Set(cssVars).size).toBe(cssVars.length)
  })

  it('defaults reproduce the hardcoded src/styles/ values', () => {
    expect(defaultUiDemoValues()).toEqual({
      laneRadius: 8,
      cardRadius: 6,
      modalRadius: 8,
      buttonRadius: 8,
      modalAlpha: 100,
      laneAlpha: 100,
      cardAlpha: 100,
      laneHoverGrow: 5,
      cardHoverGrow: 5,
      cardTextAlign: 'left',
      cardAlignItems: 'start'
    })
  })

  it('normalizes corrupt storage: drops unknown keys, re-clamps values', () => {
    const normalized = normalizeUiDemoValues({ laneRadius: 500, bogus: 1, cardTextAlign: 7 })
    expect(normalized.laneRadius).toBe(24)
    expect(normalized.cardTextAlign).toBe('left')
    expect(normalized).not.toHaveProperty('bogus')
    expect(normalizeUiDemoValues('garbage')).toEqual(defaultUiDemoValues())
  })
})
