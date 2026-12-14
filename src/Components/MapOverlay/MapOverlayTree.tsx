import { useState, useMemo, useCallback, useRef, type ReactNode } from 'react';
import { ChevronRight, ChevronDown, Eye, EyeOff, Pencil, Trash2, X, Check, ArrowDownToLine, Wifi, Plus, CalendarClock, MessageSquare, MoreHorizontal, Copy, FileDown } from 'lucide-react';
import { AnchoredMenu } from '@/Components/primitives/AnchoredMenu';
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu';
import { EmptyState } from '@/Components/primitives/EmptyState';
import { Skeleton, SkeletonRows } from '@/Components/primitives/Skeleton';
import { useLongPress } from '../../Hooks/useLongPress';
import { useShareToChat } from '../Messages/ChatSendPicker';
import type { LocalMapOverlay, OverlayFeature } from '../../Types/MapOverlayTypes';
import type { TileMetadata } from '../../lib/mapTileService';

interface OverlayRowProps {
  overlayId: string;
  className: string;
  style?: React.CSSProperties;
  onOpenMenu: (rect: DOMRect) => void;
  children: React.ReactNode;
}

function OverlayRow({ overlayId, className, style, onOpenMenu, children }: OverlayRowProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const openFromRow = useCallback(() => {
    if (rowRef.current) onOpenMenu(rowRef.current.getBoundingClientRect());
  }, [onOpenMenu]);
  const { isPressing, ...longPressHandlers } = useLongPress(() => openFromRow());
  return (
    <div
      ref={rowRef}
      data-overlay-row={overlayId}
      className={`${className} ${isPressing ? 'opacity-60' : ''}`}
      style={style}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openFromRow();
      }}
      {...longPressHandlers}
    >
      {children}
    </div>
  );
}

interface FeatureRowProps {
  featureId: string;
  className: string;
  style?: React.CSSProperties;
  onOpenMenu: (rect: DOMRect) => void;
  onClick: () => void;
  menuDisabled?: boolean;
  children: React.ReactNode;
}

function FeatureRow({ featureId, className, style, onOpenMenu, onClick, menuDisabled, children }: FeatureRowProps) {
  const rowRef = useRef<HTMLButtonElement>(null);
  const openFromRow = useCallback(() => {
    if (menuDisabled) return;
    if (rowRef.current) onOpenMenu(rowRef.current.getBoundingClientRect());
  }, [onOpenMenu, menuDisabled]);
  const { isPressing, ...longPressHandlers } = useLongPress(() => openFromRow());
  return (
    <button
      ref={rowRef}
      type="button"
      data-feature-row={featureId}
      onClick={onClick}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openFromRow();
      }}
      {...longPressHandlers}
      className={`${className} ${isPressing ? 'opacity-60' : ''}`}
      style={style}
    >
      {children}
    </button>
  );
}

interface MapOverlayTreeProps {
  overlays: LocalMapOverlay[];
  activeOverlayId: string | null;
  visibleOverlayIds: Set<string>;
  selectedFeatureId: string | null;
  selectedOverlayId?: string | null;
  onMakeActive: (overlay: LocalMapOverlay) => void;
  onToggleVisible: (overlayId: string) => void;
  onRenameOverlay: (overlay: LocalMapOverlay, name: string) => void;
  onDeleteOverlay: (overlayId: string) => void;
  onSelectFeature: (feature: OverlayFeature, overlayId: string) => void;
  onNewOverlay: () => void;
  loading?: boolean;
  tileMeta: Map<string, TileMetadata>;
  downloadingId: string | null;
  downloadProgress?: { done: number; total: number } | null;
  onDownloadTiles: (overlay: LocalMapOverlay) => void;
  onEvictTiles: (overlayId: string) => void;
  onExportOverlay?: (overlay: LocalMapOverlay, format: 'gpx' | 'kml') => void;
  linkedOverlayIds: Set<string>;
  onJumpToLinkedEvent: (overlayId: string) => void;
  onDeleteFeature: (overlayId: string, featureId: string) => void;
  onCopyFeatureToOverlay: (overlayId: string, featureId: string) => void;
  readOnlyOverlayIds?: Set<string>;
}

export function MapOverlayTree({
  overlays,
  activeOverlayId,
  visibleOverlayIds,
  selectedFeatureId,
  selectedOverlayId,
  onMakeActive,
  onToggleVisible,
  onRenameOverlay,
  onDeleteOverlay,
  onSelectFeature,
  onNewOverlay,
  loading = false,
  tileMeta,
  downloadingId,
  downloadProgress,
  onDownloadTiles,
  onEvictTiles,
  onExportOverlay,
  linkedOverlayIds,
  onJumpToLinkedEvent,
  onDeleteFeature,
  onCopyFeatureToOverlay,
  readOnlyOverlayIds,
}: MapOverlayTreeProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [contextMenu, setContextMenu] = useState<{ overlayId: string; rect: DOMRect; row: ReactNode } | null>(null);
  const [featureContextMenu, setFeatureContextMenu] = useState<{ overlayId: string; featureId: string; rect: DOMRect; row: ReactNode } | null>(null);

  const { share: shareToChat, picker: shareToChatPicker } = useShareToChat({ zIndex: 1300 });
  const shareOverlay = useCallback((overlay: LocalMapOverlay) => {
    const count = overlay.features?.length ?? 0;
    shareToChat({
      type: 'shared_ref',
      refKind: 'map-overlay',
      refId: overlay.id,
      label: overlay.name || 'Untitled overlay',
      subLabel: overlay.description || `${count} ${count === 1 ? 'feature' : 'features'}`,
    }, { kind: 'map-overlay', overlay });
  }, [shareToChat]);
  const shareFeature = useCallback((overlay: LocalMapOverlay, feature: OverlayFeature) => {
    shareToChat({
      type: 'shared_ref',
      refKind: 'map-overlay',
      refId: overlay.id,
      featureId: feature.id,
      label: feature.label || 'Waypoint',
      subLabel: overlay.name || 'Overlay',
    });
  }, [shareToChat]);

  const sorted = useMemo(
    () => [...overlays].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()),
    [overlays],
  );

  const toggleCollapse = useCallback((id: string) => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const startRename = useCallback((overlay: LocalMapOverlay) => {
    setRenamingId(overlay.id);
    setRenameValue(overlay.name);
    setTimeout(() => renameInputRef.current?.focus(), 30);
  }, []);

  const commitRename = useCallback(() => {
    if (!renamingId) return;
    const trimmed = renameValue.trim();
    const overlay = overlays.find(o => o.id === renamingId);
    if (overlay && trimmed && trimmed !== overlay.name) {
      onRenameOverlay(overlay, trimmed);
    }
    setRenamingId(null);
    setRenameValue('');
  }, [renamingId, renameValue, overlays, onRenameOverlay]);

  const cancelRename = useCallback(() => {
    setRenamingId(null);
    setRenameValue('');
  }, []);

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 min-h-0 overflow-y-auto py-1 relative">
        {sorted.length === 0 && loading ? (
          <SkeletonRows count={4} variant="icon" divided={false} />
        ) : sorted.length === 0 ? (
          <EmptyState
            title="No overlays yet"
            bordered={false}
            action={{ icon: Plus, label: 'New overlay', onClick: () => onNewOverlay() }}
          />
        ) : (
          <>
            {sorted.map((overlay) => {
            const hasChildren = overlay.features.length > 0;
            const isCollapsed = collapsed.has(overlay.id);
            const isActive = activeOverlayId === overlay.id;
            const isVisible = visibleOverlayIds.has(overlay.id);
            const isRenaming = renamingId === overlay.id;
            const isCached = tileMeta.has(overlay.id);
            const isDownloading = downloadingId === overlay.id;
            const isReadOnly = !!readOnlyOverlayIds?.has(overlay.id);

            return (
              <div key={overlay.id}>
                <OverlayRow
                  overlayId={overlay.id}
                  className={`group flex items-center gap-1.5 py-2 pr-3 transition-colors ${
                    isActive
                      ? 'bg-themeblue3/8 border-l-2 border-l-themeblue3'
                      : 'hover:bg-secondary/5 border-l-2 border-l-transparent'
                  }`}
                  style={{ paddingLeft: '12px' }}
                  onOpenMenu={(rect) => setContextMenu({
                    overlayId: overlay.id,
                    rect,
                    row: (
                      <div className="flex items-center gap-1.5 py-2 pr-3 bg-themewhite" style={{ paddingLeft: '12px' }}>
                        <span className="w-[18px] shrink-0" />
                        <span className="flex-1 min-w-0 text-[10pt] font-medium text-primary truncate">{overlay.name || 'Untitled'}</span>
                        {isVisible
                          ? <Eye size={15} className="shrink-0 text-themeblue2" />
                          : <EyeOff size={15} className="shrink-0 text-tertiary/50" />}
                      </div>
                    ),
                  })}
                >
                  {hasChildren ? (
                    <button
                      type="button"
                      className="p-0.5 rounded hover:bg-secondary/10 text-tertiary shrink-0"
                      onClick={() => toggleCollapse(overlay.id)}
                      aria-label={isCollapsed ? 'Expand' : 'Collapse'}
                    >
                      {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                    </button>
                  ) : (
                    <span className="w-[18px] shrink-0" />
                  )}

                  {isRenaming ? (
                    <input
                      ref={renameInputRef}
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename();
                        if (e.key === 'Escape') cancelRename();
                      }}
                      onBlur={commitRename}
                      onClick={(e) => e.stopPropagation()}
                      className="flex-1 min-w-0 text-[10pt] font-medium text-primary bg-transparent border-b border-themeblue3/50 focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => onMakeActive(overlay)}
                      className="flex-1 min-w-0 text-left text-[10pt] font-medium text-primary truncate"
                      title={overlay.name}
                    >
                      {overlay.name || 'Untitled'}
                    </button>
                  )}

                  {!isRenaming && linkedOverlayIds.has(overlay.id) && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onJumpToLinkedEvent(overlay.id); }}
                      className="shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-themeblue2 hover:bg-themeblue2/10 active:scale-95 transition-all"
                      aria-label="Open linked calendar event"
                      title="Open linked calendar event"
                    >
                      <CalendarClock size={13} />
                    </button>
                  )}

                  {!isRenaming && isDownloading && (
                    <>
                      {downloadProgress && downloadProgress.total > 0 && (
                        <span
                          className="shrink-0 text-[9pt] font-medium tabular-nums text-themeblue2"
                          aria-live="polite"
                          aria-label={`Downloading ${downloadProgress.done} of ${downloadProgress.total} tiles`}
                        >
                          {downloadProgress.done}/{downloadProgress.total}
                        </span>
                      )}
                      <Skeleton className="w-3 h-3 rounded-full shrink-0" />
                    </>
                  )}
                  {!isRenaming && !isDownloading && isCached && (
                    <Wifi size={12} className="shrink-0 text-themegreen" aria-label="Cached for offline" />
                  )}

                  <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {isRenaming ? (
                      <>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={cancelRename}
                          className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
                          aria-label="Cancel rename"
                        >
                          <X size={15} />
                        </button>
                        {renameValue.trim() && (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={commitRename}
                            className="w-9 h-9 rounded-full flex items-center justify-center text-themeblue2 active:scale-95 transition-all"
                            aria-label="Confirm rename"
                          >
                            <Check size={15} />
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          const rowEl = e.currentTarget.closest('[data-overlay-row]') as HTMLElement | null;
                          setContextMenu({
                            overlayId: overlay.id,
                            rect: (rowEl ?? e.currentTarget).getBoundingClientRect(),
                            row: (
                              <div className="flex items-center gap-1.5 py-2 pr-3 bg-themewhite" style={{ paddingLeft: '12px' }}>
                                <span className="w-[18px] shrink-0" />
                                <span className="flex-1 min-w-0 text-[10pt] font-medium text-primary truncate">{overlay.name || 'Untitled'}</span>
                                {isVisible
                                  ? <Eye size={15} className="shrink-0 text-themeblue2" />
                                  : <EyeOff size={15} className="shrink-0 text-tertiary/50" />}
                              </div>
                            ),
                          });
                        }}
                        className="w-9 h-9 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
                        title="More actions"
                        aria-label="More actions"
                      >
                        <MoreHorizontal size={16} />
                      </button>
                    )}
                  </div>
                </OverlayRow>

                {hasChildren && !isCollapsed && overlay.features.map((feature) => {
                  const isSelected = selectedFeatureId === feature.id
                    && (selectedOverlayId === undefined ? isActive : selectedOverlayId === overlay.id);
                  return (
                    <FeatureRow
                      key={feature.id}
                      featureId={feature.id}
                      menuDisabled={isReadOnly}
                      onClick={() => onSelectFeature(feature, overlay.id)}
                      onOpenMenu={(rect) => setFeatureContextMenu({
                        overlayId: overlay.id,
                        featureId: feature.id,
                        rect,
                        row: (
                          <div className="w-full flex items-center py-1.5 pr-3 bg-themewhite" style={{ paddingLeft: '46px' }}>
                            <span className="text-[10pt] text-primary truncate flex-1">
                              {feature.label || `Untitled ${feature.type}`}
                            </span>
                          </div>
                        ),
                      })}
                      className={`w-full flex items-center py-1.5 pr-3 text-left transition-colors ${
                        isSelected
                          ? 'bg-themeblue3/8 border-l-2 border-l-themeblue3'
                          : 'hover:bg-secondary/5 border-l-2 border-l-transparent'
                      }`}
                      style={{ paddingLeft: '46px' }}
                    >
                      <span className="text-[10pt] text-primary truncate flex-1">
                        {feature.label || `Untitled ${feature.type}`}
                      </span>
                    </FeatureRow>
                  );
                })}
              </div>
            );
          })}
          </>
        )}
      </div>

      {contextMenu && (() => {
        const overlay = overlays.find(o => o.id === contextMenu.overlayId);
        if (!overlay) return null;
        const isCached = tileMeta.has(overlay.id);
        const isDownloading = downloadingId === overlay.id;
        const noFeatures = overlay.features.length === 0;
        const cacheBusy = downloadingId !== null && !isDownloading;
        const isVisible = visibleOverlayIds.has(overlay.id);
        const visibilityItem: ContextMenuItem = isVisible
          ? { key: 'visibility', label: 'Hide on map', icon: EyeOff, onAction: () => onToggleVisible(overlay.id) }
          : { key: 'visibility', label: 'View on map', icon: Eye, onAction: () => onToggleVisible(overlay.id) };
        const exportItems: ContextMenuItem[] = onExportOverlay && !noFeatures
          ? [{
              key: 'export',
              label: 'Export',
              icon: FileDown,
              submenu: [
                { key: 'export-gpx', label: 'GPX', icon: FileDown, onAction: () => onExportOverlay(overlay, 'gpx') },
                { key: 'export-kml', label: 'KML', icon: FileDown, onAction: () => onExportOverlay(overlay, 'kml') },
              ],
            }]
          : [];
        const tileItems: ContextMenuItem[] = isCached
          ? [{ key: 'evict', label: 'Remove offline tiles', icon: X, onAction: () => onEvictTiles(overlay.id) }]
          : isDownloading || noFeatures || cacheBusy
            ? []
            : [{ key: 'download', label: 'Download offline tiles', icon: ArrowDownToLine, onAction: () => onDownloadTiles(overlay) }];
        const items: ContextMenuItem[] = readOnlyOverlayIds?.has(overlay.id) ? [visibilityItem] : [
              visibilityItem,
              { key: 'rename', label: 'Rename', icon: Pencil, onAction: () => startRename(overlay) },
              { key: 'share-to-chat', label: 'Share to chat', icon: MessageSquare, onAction: () => shareOverlay(overlay) },
              ...exportItems,
              ...tileItems,
              { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => onDeleteOverlay(overlay.id) },
        ];
        return (
          <AnchoredMenu
            isOpen
            anchorRect={contextMenu.rect}
            row={contextMenu.row}
            items={items}
            onClose={() => setContextMenu(null)}
            layout="list"
          />
        );
      })()}

      {featureContextMenu && (() => {
        const overlay = overlays.find(o => o.id === featureContextMenu.overlayId);
        const feature = overlay?.features.find(f => f.id === featureContextMenu.featureId);
        if (!overlay || !feature) return null;
        const items: ContextMenuItem[] = [
              { key: 'edit', label: 'Edit', icon: Pencil, onAction: () => onSelectFeature(feature, overlay.id) },
              { key: 'share-to-chat', label: 'Share to chat', icon: MessageSquare, onAction: () => shareFeature(overlay, feature) },
              { key: 'copy-to-overlay', label: 'Copy to overlay…', icon: Copy, onAction: () => onCopyFeatureToOverlay(overlay.id, feature.id) },
              { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onAction: () => onDeleteFeature(overlay.id, feature.id) },
        ];
        return (
          <AnchoredMenu
            isOpen
            anchorRect={featureContextMenu.rect}
            row={featureContextMenu.row}
            items={items}
            onClose={() => setFeatureContextMenu(null)}
            layout="list"
          />
        );
      })()}

      {shareToChatPicker}
    </div>
  );
}
