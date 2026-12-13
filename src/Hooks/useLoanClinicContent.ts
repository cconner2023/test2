
import { useEffect, useRef, useState } from 'react'
import { getClinicNoteContent, type ClinicNoteContent } from '../lib/supervisorService'

const cache = new Map<string, ClinicNoteContent>()

export function useLoanClinicContent(clinicIds: string[]): ClinicNoteContent[] {
  const key = [...clinicIds].sort().join(',')
  const [contents, setContents] = useState<ClinicNoteContent[]>(
    () => clinicIds.map(id => cache.get(id)).filter((c): c is ClinicNoteContent => !!c),
  )
  const keyRef = useRef(key)
  keyRef.current = key

  useEffect(() => {
    if (clinicIds.length === 0) {
      setContents([])
      return
    }
    let cancelled = false
    Promise.all(
      clinicIds.map(async id => {
        const hit = cache.get(id)
        if (hit) return hit
        const res = await getClinicNoteContent(id)
        if (res.success) {
          const content: ClinicNoteContent = {
            textExpanders: res.textExpanders,
            planOrderTags: res.planOrderTags,
            planInstructionTags: res.planInstructionTags,
            planOrderSets: res.planOrderSets,
            clinicName: res.clinicName,
          }
          cache.set(id, content)
          return content
        }
        return null
      }),
    ).then(results => {
      if (cancelled || keyRef.current !== key) return
      setContents(results.filter((c): c is ClinicNoteContent => !!c))
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return contents
}
