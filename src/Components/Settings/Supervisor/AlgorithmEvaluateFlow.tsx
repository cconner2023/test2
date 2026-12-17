import { useMemo, useState, type ReactNode } from 'react'
import { EvaluationStep } from './EvaluationStep'
import { listAlgorithmEvalUnits } from '../../../Utilities/algorithmCompetency'
import type { StepResult } from '../../../Types/SupervisorTestTypes'
import { INSET } from '@/Components/primitives/rowDensity'
import { ListGroupLabel } from '@/Components/primitives/Section'

interface AlgorithmEvaluateFlowProps {
  algorithmId: string
  onSubmitUnit: (trainingItemId: string, stepResults: StepResult[], notes: string) => Promise<boolean>
  onComplete: () => void
  onHeaderActions?: (node: ReactNode | null) => void
}

export function AlgorithmEvaluateFlow({
  algorithmId,
  onSubmitUnit,
  onComplete,
  onHeaderActions,
}: AlgorithmEvaluateFlowProps) {
  const units = useMemo(() => listAlgorithmEvalUnits(algorithmId), [algorithmId])
  const [index, setIndex] = useState(0)

  if (units.length === 0) {
    return (
      <div className={`${INSET} py-12 text-center text-tertiary`}>
        No evaluable components for {algorithmId}.
      </div>
    )
  }

  const unit = units[index]

  const handleUnitSubmit = async (stepResults: StepResult[], notes: string) => {
    const recorded = await onSubmitUnit(unit.trainingItemId, stepResults, notes)
    if (!recorded) return
    if (index + 1 < units.length) {
      setIndex(index + 1)
    } else {
      onComplete()
    }
  }

  return (
    <>
      <div className={`${INSET} pt-4 pb-3 border-b border-tertiary/10`}>
        <ListGroupLabel inset={false}>{unit.title}</ListGroupLabel>
        <div className="flex items-center gap-2 mt-1.5">
          <div className="flex-1 h-1.5 rounded-full bg-tertiary/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-themeblue3 transition-all"
              style={{ width: `${(index / units.length) * 100}%` }}
            />
          </div>
          <span className="text-[9pt] text-tertiary shrink-0 w-10 text-right">
            {index + 1}/{units.length}
          </span>
        </div>
      </div>

      <EvaluationStep
        key={unit.trainingItemId}
        taskNumber={unit.trainingItemId}
        hasNext={index + 1 < units.length}
        onSubmit={handleUnitSubmit}
        onHeaderActions={onHeaderActions}
      />
    </>
  )
}
