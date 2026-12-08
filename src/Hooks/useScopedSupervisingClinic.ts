import { useEffect } from 'react'
import { useAuthStore } from '../stores/useAuthStore'

let hosts = 0

export function useScopedSupervisingClinic() {
  useEffect(() => {
    hosts += 1
    return () => {
      hosts -= 1
      setTimeout(() => {
        if (hosts > 0) return
        const { clinicId, supervisingClinicId } = useAuthStore.getState()
        if (clinicId && supervisingClinicId !== clinicId) {
          useAuthStore.setState({ supervisingClinicId: clinicId })
        }
      }, 0)
    }
  }, [])
}
