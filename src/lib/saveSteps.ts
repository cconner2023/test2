import type { ServiceResult } from './result'

export interface SaveStep {
  label: string
  run: () => Promise<ServiceResult>
}

export async function runSaveSteps(steps: SaveStep[]): Promise<string | null> {
  const failed: string[] = []
  for (const step of steps) {
    const result = await step.run()
    if (!result.success) failed.push(`${step.label} (${result.error || 'failed'})`)
  }
  return failed.length > 0 ? `Not saved: ${failed.join(', ')}.` : null
}
