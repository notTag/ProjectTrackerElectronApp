import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { rulesEditRewritesPrompt } from './moveRules'

const PROMPTS_DIRECTORY = join(__dirname, '../../SwimlaneAgentPrompt')

const laneFolders = readdirSync(PROMPTS_DIRECTORY, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)

const promptFilePaths = laneFolders.flatMap((laneFolder) => {
  const laneDirectory = join(PROMPTS_DIRECTORY, laneFolder)
  const markdownFiles = readdirSync(laneDirectory).filter((fileName) => fileName.endsWith('.md'))
  return markdownFiles.map((fileName) => join(laneFolder, fileName))
})

describe('SwimlaneAgentPrompt files', () => {
  it('finds the prompt files', () => {
    expect(promptFilePaths.length).toBeGreaterThan(0)
  })

  for (const promptFilePath of promptFilePaths) {
    it(`${promptFilePath} round-trips through the Rules view`, () => {
      const prompt = readFileSync(join(PROMPTS_DIRECTORY, promptFilePath), 'utf8')
      if (!prompt.trim()) return
      expect(rulesEditRewritesPrompt(prompt)).toBe(false)
    })
  }
})
