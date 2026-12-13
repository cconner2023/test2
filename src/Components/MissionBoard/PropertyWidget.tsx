import { AlertTriangle, PackageCheck, Truck, Wrench } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAuth } from '../../Hooks/useAuth'
import { useNavigationStore } from '../../stores/useNavigationStore'
import { usePropertyReadiness } from '../../Hooks/usePropertyReadiness'

function ReadinessRow({ icon: Icon, label, count, urgent, onClick }: {
  icon: LucideIcon
  label: string
  count?: number
  urgent?: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-3 w-full text-left rounded-lg px-1.5 py-1.5 active:bg-themeblue2/10 transition-colors"
    >
      <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${urgent ? 'bg-themered/15' : 'bg-themeblue2/15'}`}>
        <Icon size={16} className={urgent ? 'text-themered' : 'text-themeblue2'} />
      </div>
      <span className="flex-1 min-w-0 text-[10pt] text-primary truncate">{label}</span>
      {count != null && count > 0 && (
        <span className={`min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center shrink-0 ${urgent ? 'bg-themered' : 'bg-themeblue2'}`}>
          <span className="text-[9pt] font-semibold text-white leading-none tabular-nums">{count > 9 ? '9+' : count}</span>
        </span>
      )}
    </button>
  )
}

export function PropertyWidget() {
  const { clinicId } = useAuth()
  const { shortLines, expiringVehicleIds, faultVehicleIds } = usePropertyReadiness(clinicId)
  const openPropertyShortages = useNavigationStore(s => s.openPropertyShortages)
  const openPropertyZone = useNavigationStore(s => s.openPropertyZone)
  const setShowPropertyDrawer = useNavigationStore(s => s.setShowPropertyDrawer)

  const expiring = expiringVehicleIds.length
  const faults = faultVehicleIds.length
  const allClear = shortLines === 0 && expiring === 0 && faultVehicleIds.length === 0

  const openDispatches = () => {
    if (expiringVehicleIds.length === 1) openPropertyZone(expiringVehicleIds[0])
    else setShowPropertyDrawer(true)
  }

  const openFaults = () => {
    if (faultVehicleIds.length === 1) openPropertyZone(faultVehicleIds[0])
    else setShowPropertyDrawer(true)
  }

  return (
    <div className="px-2.5 py-2 flex flex-col gap-1">
      {allClear ? (
        <ReadinessRow
          icon={PackageCheck}
          label="All accounted for"
          onClick={() => openPropertyShortages()}
        />
      ) : (
        <>
          {shortLines > 0 && (
            <ReadinessRow
              icon={AlertTriangle}
              label={`${shortLines} line${shortLines === 1 ? '' : 's'} short`}
              count={shortLines}
              urgent
              onClick={() => openPropertyShortages()}
            />
          )}
          {expiring > 0 && (
            <ReadinessRow
              icon={Truck}
              label={`${expiring} dispatch${expiring === 1 ? '' : 'es'} expiring`}
              count={expiring}
              urgent
              onClick={openDispatches}
            />
          )}
          {faults > 0 && (
            <ReadinessRow
              icon={Wrench}
              label={`${faults} vehicle fault${faults === 1 ? '' : 's'}`}
              count={faults}
              urgent
              onClick={openFaults}
            />
          )}
        </>
      )}
    </div>
  )
}
