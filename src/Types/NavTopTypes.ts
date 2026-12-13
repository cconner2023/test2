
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

interface ImportProps {
  isImportExpanded?: boolean
  onImportExpandToggle?: () => void
}

interface NavigationActions {
  onBackClick?: () => void
  onMenuClick?: () => void
  onInfoClick?: () => void
  onMessagesClick?: () => void
  onSearchClick?: () => void
  onSearchClose?: () => void
}

interface UIState {
  showBack?: boolean
  showMenu?: boolean
  dynamicTitle?: string
  isMobile: boolean
  isAlgorithmView?: boolean
  rightSlot?: React.ReactNode
  searchDropdown?: React.ReactNode
  shell?: { title: string; onClose: () => void } | null
  mobileSearchOpen?: boolean
}

export interface NavTopProps {
  search: SearchProps
  import?: ImportProps
  actions: NavigationActions
  ui: UIState
}
