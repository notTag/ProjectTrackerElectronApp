import { reactive, ref } from 'vue'

type ControlScope = 'app' | 'board'

type RangeControl = {
  scope: ControlScope
  kind: 'range'
  key: string
  label: string
  cssVar: string
  min: number
  max: number
  defaultValue: number
  unit: 'px' | ''
}

type ChoiceControl = {
  scope: ControlScope
  kind: 'choice'
  key: string
  label: string
  cssVar: string
  options: { value: string; label: string }[]
  defaultValue: string
}

export type UiDemoControl = RangeControl | ChoiceControl
export type UiDemoValues = Record<string, number | string>

const radius = (scope: ControlScope, surface: string, label: string, defaultValue: number): RangeControl => ({
  scope,
  kind: 'range',
  key: `${surface}Radius`,
  label,
  cssVar: `--ui-radius-${surface}`,
  min: 0,
  max: 24,
  defaultValue,
  unit: 'px'
})

const alpha = (scope: ControlScope, surface: string, label: string): RangeControl => ({
  scope,
  kind: 'range',
  key: `${surface}Alpha`,
  label,
  cssVar: `--ui-alpha-${surface}`,
  min: 0,
  max: 100,
  defaultValue: 100,
  unit: ''
})

export const UI_DEMO_CONTROLS: UiDemoControl[] = [
  radius('board', 'lane', 'Swimlane radius', 8),
  radius('board', 'card', 'Ticket card radius', 6),
  radius('app', 'modal', 'Modal radius', 8),
  radius('app', 'button', 'Button radius', 8),
  alpha('app', 'modal', 'Modal opacity %'),
  alpha('board', 'lane', 'Swimlane opacity %'),
  alpha('board', 'card', 'Ticket card opacity %'),
  {
    scope: 'board',
    kind: 'range',
    key: 'laneHoverGrow',
    label: 'Swimlane hover grow %',
    cssVar: '--ui-lane-hover-grow',
    min: 0,
    max: 25,
    defaultValue: 5,
    unit: ''
  },
  {
    scope: 'board',
    kind: 'range',
    key: 'cardHoverGrow',
    label: 'Ticket hover grow %',
    cssVar: '--ui-card-hover-grow',
    min: 0,
    max: 25,
    defaultValue: 5,
    unit: ''
  },
  {
    scope: 'board',
    kind: 'choice',
    key: 'cardTextAlign',
    label: 'Card text justify',
    cssVar: '--ui-card-text-align',
    options: [
      { value: 'left', label: 'Left' },
      { value: 'center', label: 'Center' },
      { value: 'right', label: 'Right' }
    ],
    defaultValue: 'left'
  },
  {
    scope: 'board',
    kind: 'choice',
    key: 'cardAlignItems',
    label: 'Card content align',
    cssVar: '--ui-card-align-items',
    options: [
      { value: 'start', label: 'Top' },
      { value: 'center', label: 'Middle' },
      { value: 'end', label: 'Bottom' }
    ],
    defaultValue: 'start'
  }
]

export const clampValue = (control: UiDemoControl, raw: unknown): number | string => {
  if (control.kind === 'choice') {
    const isAllowed = control.options.some((option) => option.value === raw)
    return isAllowed ? (raw as string) : control.defaultValue
  }
  const numeric = typeof raw === 'string' && raw.trim() === '' ? NaN : Number(raw)
  if (!Number.isFinite(numeric)) return control.defaultValue
  const rounded = Math.round(numeric)
  return Math.min(control.max, Math.max(control.min, rounded))
}

export const toCssValue = (control: UiDemoControl, value: number | string) =>
  control.kind === 'range' ? `${value}${control.unit}` : String(value)

export const defaultUiDemoValues = (): UiDemoValues =>
  Object.fromEntries(UI_DEMO_CONTROLS.map((control) => [control.key, control.defaultValue]))

export const normalizeUiDemoValues = (stored: unknown): UiDemoValues => {
  const source = stored && typeof stored === 'object' ? (stored as Record<string, unknown>) : {}
  return Object.fromEntries(
    UI_DEMO_CONTROLS.map((control) => [control.key, clampValue(control, source[control.key])])
  )
}

const STORAGE_KEY = 'project-tracker-ui-demo'

type StoredUiDemo = { values?: unknown }

const readStored = (): StoredUiDemo => {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

const initialStored = readStored()

export const uiDemoValues = reactive<UiDemoValues>(normalizeUiDemoValues(initialStored.values))
// Module scope so the panel's open state survives BoardView remounts within a session.
export const uiDemoPanelOpen = ref(false)
export type SettingsSection = 'metrics' | 'display' | 'autoRun' | 'leadOrchestrator' | 'workflows' | 'ui' | 'machine' | 'apiKeys'
// ponytail: app-session only, never saved; reopening shows the last-picked section.
export const selectedSettingsSection = ref<SettingsSection>('display')

export const applyUiDemo = (values: UiDemoValues = uiDemoValues) => {
  const rootStyle = document.documentElement.style
  for (const control of UI_DEMO_CONTROLS) {
    rootStyle.setProperty(control.cssVar, toCssValue(control, values[control.key]))
  }
}

export const saveUiDemo = () => {
  try {
    const payload = { values: { ...uiDemoValues } }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Storage full or unavailable: the knobs still work for this session.
  }
}

export const resetUiDemo = (controls: UiDemoControl[]) => {
  for (const control of controls) uiDemoValues[control.key] = control.defaultValue
}
