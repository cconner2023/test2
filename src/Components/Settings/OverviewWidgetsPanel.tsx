import { useCallback, useMemo } from 'react'
import { LayoutDashboard } from 'lucide-react'
import { useUserProfile } from '../../Hooks/useUserProfile'
import { useFeatureGate } from '../../lib/featureGate'
import type { OverviewWidgetId } from '../../Data/User'
import { OVERVIEW_WIDGET_META } from '../../Data/User'
import { ToggleSwitch } from './ToggleSwitch'
import { SettingsRow, SettingsToggleRow } from './SettingsToggleRow'
import { MetaBadge } from '@/Components/primitives/MetaBadge'
import { ClusterRosterSection } from '../ClusterRosterSection'
import type { SubCluster } from '../../lib/subClusterService'
import { SettingsPage, SettingsColumn } from './SettingsPage'

const WIDGET_GROUPS: Array<{ id: string; name: string; ids: OverviewWidgetId[] }> = [
    { id: 'clinical',   name: 'Clinical',   ids: ['tracking', 'saved-notes'] },
    { id: 'operations', name: 'Operations', ids: ['week-view', 'map-overlay', 'property'] },
    { id: 'comms',      name: 'Comms',      ids: ['messages'] },
]

const WIDGET_GROUP_OF = Object.fromEntries(
    WIDGET_GROUPS.flatMap(g => g.ids.map(id => [id, g.id]))
) as Record<OverviewWidgetId, string>

const WIDGET_ORDER: OverviewWidgetId[] = WIDGET_GROUPS.flatMap(g => g.ids)

const DEFAULT_WIDGETS: OverviewWidgetId[] = ['week-view', 'messages']

export function OverviewWidgetsPanel() {
    const { profile, updateProfile, syncProfileField } = useUserProfile()
    const showProperty = useFeatureGate('propertyAccountability')
    const showTracking = useFeatureGate('trackingBoard')
    const widgetOrder = useMemo(() => WIDGET_ORDER
        .filter(id => id !== 'property' || showProperty)
        .filter(id => id !== 'tracking' || showTracking), [showProperty, showTracking])

    const groupUnits = useMemo<SubCluster[]>(() => WIDGET_GROUPS
        .filter(g => g.ids.some(id => widgetOrder.includes(id)))
        .map(g => ({ id: g.id, clinic_id: '', name: g.name, created_at: '' })), [widgetOrder])

    const groupOf = useCallback((id: OverviewWidgetId) => WIDGET_GROUP_OF[id], [])

    const isVisible = profile.overviewWidgets !== null
    const VALID_IDS = new Set<string>(widgetOrder)
    const active: OverviewWidgetId[] = Array.from(new Set(
        (profile.overviewWidgets ?? DEFAULT_WIDGETS)
            .map(id => (id as string) === 'gantt' || (id as string) === 'kanban' ? 'week-view' : id)
            .filter((id): id is OverviewWidgetId => VALID_IDS.has(id))
    ))

    const save = (widgets: OverviewWidgetId[] | null) => {
        updateProfile({ overviewWidgets: widgets })
        syncProfileField({ overview_widgets: widgets })
    }

    const toggleVisible = () => {
        save(isVisible ? null : DEFAULT_WIDGETS)
    }

    const toggleWidget = (id: OverviewWidgetId) => {
        const isOn = active.includes(id)
        if (isOn) {
            save(active.filter(w => w !== id))
        } else {
            save([...active, id])
        }
    }

    return (
        <SettingsPage className="h-full">
            <SettingsColumn>
                <p className="order-1 text-[10pt] text-tertiary leading-relaxed">
                    Choose the widgets shown in the mission overview. Hiding it removes the panel from the home screen.
                </p>

                <div className="order-2 rounded-2xl overflow-hidden">
                    <SettingsToggleRow
                        icon={LayoutDashboard}
                        label="Show Mission Overview"
                        subtitle="Display the overview panel on the home screen"
                        checked={isVisible}
                        onChange={toggleVisible}
                        card
                    />
                </div>
            </SettingsColumn>

            <SettingsColumn>
                {isVisible && (
                    <ClusterRosterSection<OverviewWidgetId>
                        className="order-3"
                        title="Widgets"
                        subUnits={groupUnits}
                        members={widgetOrder}
                        subUnitIdOf={groupOf}
                        itemsClassName="divide-y divide-tertiary/10"
                        renderItem={(id) => {
                            const meta = OVERVIEW_WIDGET_META[id]
                            const isOn = active.includes(id)
                            return (
                                <SettingsRow
                                    key={id}
                                    label={meta.label}
                                    onClick={() => { if (!meta.disabled) toggleWidget(id) }}
                                    disabled={!!meta.disabled && !isOn}
                                    trailing={meta.disabled
                                        ? <MetaBadge>Soon</MetaBadge>
                                        : <ToggleSwitch checked={isOn} />}
                                />
                            )
                        }}
                    />
                )}
            </SettingsColumn>
        </SettingsPage>
    )
}
