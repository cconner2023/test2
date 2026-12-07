/**
 * Floating map control button (zoom, attribution info, edit entry). Shared by
 * MapView and PropertyLocationMap so both canvases' controls stay identical.
 */
export const MAP_CTRL_BTN =
  'w-9 h-9 rounded-lg flex items-center justify-center bg-themewhite2/90 dark:bg-themewhite3/90 text-primary shadow-sm active:scale-95 transition-all backdrop-blur-sm'

export const MAP_CTRL_ARMED = 'ring-1 ring-themeblue3 text-themeblue3'
export const MAP_CTRL_DANGER = 'text-themeredred'
export const MAP_CTRL_COMMIT = 'ring-1 ring-themegreen text-themegreen'
export const MAP_CTRL_DIVIDER = 'shrink-0 w-px h-5 mx-0.5 bg-primary/20'
