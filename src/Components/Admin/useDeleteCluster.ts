import { deleteClinic, type AdminClinic } from '../../lib/adminService'
import { invalidate } from '../../stores/useInvalidationStore'
import { useConfirmAction } from '../../Hooks/useConfirmAction'

export function useDeleteCluster(onDeleted?: (clinicId: string) => void) {
  return useConfirmAction<AdminClinic>({
    title: c => `Delete ${c.name}?`,
    subtitle: 'Permanent. All associated data removed.',
    confirmLabel: 'Delete',
    run: c => deleteClinic(c.id),
    onDone: c => {
      invalidate('clinics', 'users', 'subClusters')
      onDeleted?.(c.id)
    },
  })
}
