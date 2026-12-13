import { useEffect } from 'react'
import { useCalendarStore } from '../stores/useCalendarStore'
import { useClinicConfig } from './useClinicConfig'

export function useClinicCategoryColorsSync(targetClinicId?: string | null): void {
  const categoryColors = useClinicConfig(targetClinicId).categoryColors
  const setClinicCategoryColors = useCalendarStore(s => s.setClinicCategoryColors)

  useEffect(() => {
    setClinicCategoryColors(categoryColors)
  }, [categoryColors, setClinicCategoryColors])
}
