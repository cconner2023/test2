// Types/NavTopTypes.ts - Grouped prop interfaces for NavTop component

/**
 * Search-related props grouped together
 */
interface SearchProps {
  searchInput: string
  onSearchChange: (value: string) => void
  onSearchFocus?: () => void
  onSearchClear?: () => void
  onSearchCollapse?: () => void
  searchInputRef?: React.RefObject<HTMLInputElement>
  isSearchExpanded?: boolean
  onSearchExpandToggle?: () => void
}

/**
 * Import/barcode-related props grouped together
 */
interface ImportProps {
  isImportExpanded?: boolean
  onImportExpandToggle?: () => void
}

/**
 * Navigation action handlers grouped together
 */
interface NavigationActions {
  onBackClick?: () => void
  onMenuClick?: () => void
  onKnowledgeBaseClick?: () => void
  onInfoClick?: () => void
  onMessagesClick?: () => void
  onSearchClick?: () => void
  onSearchClose?: () => void
}

/**
 * UI state and display props grouped together
 */
interface UIState {
  showBack?: boolean
  showMenu?: boolean
  dynamicTitle?: string
  isMobile: boolean
  isAlgorithmView?: boolean
  /** Mode-scoped chrome injected into the mobile right-side slot, replacing the default messages/info buttons. */
  rightSlot?: React.ReactNode
  /** Desktop: lifted results card anchored under the search pill. */
  searchDropdown?: React.ReactNode
  shell?: { title: string; onClose: () => void } | null
  mobileSearchOpen?: boolean
}

/**
 * Complete NavTop props - now organized into 3 logical groups
 */
export interface NavTopProps {
  search: SearchProps
  import?: ImportProps
  actions: NavigationActions
  ui: UIState
}
