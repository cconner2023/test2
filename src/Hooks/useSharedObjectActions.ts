
import { useCallback } from 'react'
import { useNavigationStore } from '../stores/useNavigationStore'
import { useAuth } from './useAuth'
import { useCalendarWrite } from './useCalendarWrite'
import { useMapOverlayWrite } from './useMapOverlayWrite'
import { useNoteBlocksIngest, type IngestScope } from './useNoteBlocksIngest'
import { unpackBundle, bundleToEvent, bundleToOverlay, bundleToPropertyItem } from '../lib/objectBundle'
import { usePropertyStore } from '../stores/usePropertyStore'
import { loadIngested, markIngested } from '../lib/bundleIngestLog'
import type { SharedRefContent, SharedBundleContent } from '../lib/signal/messageContent'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('useSharedObjectActions')

export function useSharedObjectActions() {
  const openCalendarEvent = useNavigationStore(s => s.openCalendarEvent)
  const setShowMapOverlayDrawer = useNavigationStore(s => s.setShowMapOverlayDrawer)
  const setShowPropertyDrawer = useNavigationStore(s => s.setShowPropertyDrawer)
  const { user, clinicId } = useAuth()
  const { writeEvent } = useCalendarWrite()
  const { writeOverlay } = useMapOverlayWrite()
  const { ingest, canIngestToClinic } = useNoteBlocksIngest()

  const openRef = useCallback((c: SharedRefContent) => {
    if (c.refKind === 'calendar-event') openCalendarEvent(c.refId)
    else if (c.refKind === 'property-item') setShowPropertyDrawer(true, c.refId)
    else setShowMapOverlayDrawer(true, c.refId, c.featureId ?? null)
  }, [openCalendarEvent, setShowPropertyDrawer, setShowMapOverlayDrawer])

  const addBundle = useCallback(async (c: SharedBundleContent, scope: IngestScope = 'personal') => {
    if (!user?.id || !clinicId) return
    try {
      const res = await unpackBundle(c.path, c.key, c.contentHash, c.store)
      if (!res.ok) { logger.warn('Bundle unpack failed'); return }
      const b = res.data
      const ctx = { clinicId, userId: user.id, now: new Date().toISOString() }
      if (b.kind === 'note-blocks') {
        const r = ingest(b, scope)
        const added = r.added.templates + r.added.orderSets + r.added.tags
        const scopeBlocked = scope === 'personal' && added === 0 && (r.skipped.orderSets + r.skipped.tags) > 0
        if (!scopeBlocked) markIngested(c.contentHash)
      } else if (b.kind === 'calendar-event') {
        const event = bundleToEvent(b, ctx)
        await writeEvent(event)
        markIngested(c.contentHash)
        openCalendarEvent(event.id)
      } else if (b.kind === 'property-item') {
        const created = await usePropertyStore.getState().addItem(bundleToPropertyItem(b, ctx))
        if (!created) { logger.warn('Property bundle ingest write failed'); return }
        markIngested(c.contentHash)
        setShowPropertyDrawer(true, created.id)
      } else {
        const written = await writeOverlay(bundleToOverlay(b, ctx))
        markIngested(c.contentHash)
        if (written) setShowMapOverlayDrawer(true, written.id, null)
      }
    } catch (e) {
      logger.warn('Bundle ingest failed:', e instanceof Error ? e.message : e)
    }
  }, [user?.id, clinicId, ingest, writeEvent, writeOverlay, openCalendarEvent, setShowMapOverlayDrawer, setShowPropertyDrawer])

  const isAdded = useCallback((contentHash: string) => loadIngested().has(contentHash), [])

  return { openRef, addBundle, isAdded, canIngestToClinic }
}
