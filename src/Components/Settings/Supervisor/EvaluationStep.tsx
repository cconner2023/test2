import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Check, ChevronRight, X } from 'lucide-react'
import { type PerformanceStep } from '../../../Data/TrainingData'
import { getEvaluableTaskData } from '../../../Utilities/algorithmCompetency'
import type { StepResult } from '../../../Types/SupervisorTestTypes'
import { StepCallout } from '../../TrainingStepComponents'
import { SectionHeader } from '@/Components/primitives/Section'
import { INSET, useRowDensity } from '@/Components/primitives/rowDensity'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { TextArea } from '@/Components/primitives/FormInputs'

export function EvaluationStep({
  taskNumber,
  hasNext = false,
  onSubmit,
  onHeaderActions,
}: {
  taskNumber: string
  hasNext?: boolean
  onSubmit: (stepResults: StepResult[], notes: string) => void
  onHeaderActions?: (node: ReactNode | null) => void
}) {
  const taskData = getEvaluableTaskData(taskNumber)
  const [results, setResults] = useState<Map<string, 'GO' | 'NO_GO'>>(new Map())
  const [notes, setNotes] = useState('')
  const { insetL, trailingInset } = useRowDensity()

  const gradedSet = useMemo(() => new Set(taskData?.gradedSteps ?? []), [taskData])
  const gradedStepNumbers = (taskData?.performanceSteps ?? [])
    .filter(s => gradedSet.has(s.number))
    .map(s => s.number)
  const totalSteps = gradedStepNumbers.length
  const evaluatedCount = gradedStepNumbers.filter(n => results.has(n)).length
  const allEvaluated = evaluatedCount === totalSteps

  const handleSubmit = useCallback(() => {
    if (!taskData) return
    const stepResults: StepResult[] = taskData.performanceSteps
      .filter(step => gradedSet.has(step.number))
      .map(step => ({
        stepNumber: step.number,
        result: results.get(step.number) ?? null,
      }))
    onSubmit(stepResults, notes)
  }, [taskData, gradedSet, results, notes, onSubmit])

  const headerActions = useMemo(() => taskData && allEvaluated ? (
    <PillButton
      icon={hasNext ? ChevronRight : Check}
      iconSize={18}
      accent="success"
      onClick={handleSubmit}
      label={hasNext ? 'Next' : 'Submit evaluation'}
    />
  ) : null, [taskData, hasNext, allEvaluated, handleSubmit])

  useEffect(() => {
    onHeaderActions?.(headerActions)
    return () => onHeaderActions?.(null)
  }, [headerActions, onHeaderActions])

  if (!taskData) {
    return <div className={`${INSET} py-12 text-center text-tertiary`}>Task data not available</div>
  }

  const toggleResult = (stepNumber: string, value: 'GO' | 'NO_GO') => {
    setResults(prev => {
      const next = new Map(prev)
      if (next.get(stepNumber) === value) {
        next.delete(stepNumber)
      } else {
        next.set(stepNumber, value)
      }
      return next
    })
  }

  return (
    <div>
      <div className="pt-4">

        {taskData.caution && (
          <div className={`${INSET} mb-4`}>
            <StepCallout type="caution" text={taskData.caution} />
          </div>
        )}

        <div className={`${INSET} mb-5`}>
          <SectionHeader>Standards</SectionHeader>
          <p className="text-sm text-primary leading-relaxed">{taskData.standards}</p>
        </div>

        <div className="mb-5">
          <div className={INSET}><SectionHeader>Performance Steps</SectionHeader></div>
          {(() => {
            const segments: { steps: PerformanceStep[]; trailingCallouts: { type: 'warning' | 'caution' | 'note'; text: string }[] }[] = []
            let current: PerformanceStep[] = []

            for (const step of taskData.performanceSteps) {
              const callouts: { type: 'warning' | 'caution' | 'note'; text: string }[] = []
              if (step.warning) callouts.push({ type: 'warning', text: step.warning })
              if (step.caution) callouts.push({ type: 'caution', text: step.caution })
              if (step.note) callouts.push({ type: 'note', text: step.note })

              current.push(step)

              if (callouts.length > 0) {
                segments.push({ steps: current, trailingCallouts: callouts })
                current = []
              }
            }
            if (current.length > 0) {
              segments.push({ steps: current, trailingCallouts: [] })
            }

            return segments.map((segment, segIdx) => (
              <div key={segIdx}>
                <div className={`${insetL} ${trailingInset} py-1`}>
                  {segment.steps.map(step => {
                    const isGraded = gradedSet.has(step.number)
                    const currentResult = results.get(step.number)
                    const parentIsGraded = step.isSubStep && (() => {
                      const parentNum = step.number.replace(/[a-z]+$/i, '')
                      return gradedSet.has(parentNum)
                    })()
                    return (
                      <div key={step.number} className={`flex items-center gap-2 py-2 ${step.isSubStep ? 'ml-6' : ''} ${parentIsGraded && !isGraded ? 'pr-[4.5rem]' : ''}`}>
                        <span className="text-[9pt] text-tertiary font-mono w-6 shrink-0">
                          {step.number}
                        </span>
                        <p className={`text-sm flex-1 min-w-0 ${isGraded ? 'text-primary' : 'text-tertiary'}`}>{step.text}</p>
                        {isGraded && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => toggleResult(step.number, 'NO_GO')}
                              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all active:scale-90
                                ${currentResult === 'NO_GO'
                                  ? 'bg-themeredred text-white'
                                  : 'bg-themewhite2 text-tertiary hover:text-themeredred hover:bg-themeredred/10'
                                }`}
                              aria-label={`NO GO step ${step.number}`}
                            >
                              <X size={15} strokeWidth={2.5} />
                            </button>
                            <button
                              onClick={() => toggleResult(step.number, 'GO')}
                              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all active:scale-90
                                ${currentResult === 'GO'
                                  ? 'bg-themegreen text-white'
                                  : 'bg-themewhite2 text-tertiary hover:text-themegreen hover:bg-themegreen/10'
                                }`}
                              aria-label={`GO step ${step.number}`}
                            >
                              <Check size={15} strokeWidth={2.5} />
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
                {segment.trailingCallouts.map((c, ci) => (
                  <div key={ci} className={`${INSET} py-1`}>
                    <StepCallout type={c.type} text={c.text} />
                  </div>
                ))}
              </div>
            ))
          })()}
        </div>

        <div className="mb-5">
          <TextArea
            label="Supervisor notes"
            value={notes}
            onChange={setNotes}
            rows={3}
          />
        </div>
      </div>
    </div>
  )
}
