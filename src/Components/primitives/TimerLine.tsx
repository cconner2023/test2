import { useEffect, useState } from 'react'

interface TimerLineProps {
  ms: number
  bar: string
  to?: number
  easing?: string
}

export function TimerLine({ ms, bar, to = 100, easing = 'linear' }: TimerLineProps) {
  const [run, setRun] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setRun(true))
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <span className="absolute bottom-0 inset-x-0 h-[3px] bg-primary/5">
      <span
        className={`block h-full ${bar}`}
        style={{ width: run ? `${to}%` : '0%', transition: `width ${ms}ms ${easing}` }}
      />
    </span>
  )
}
