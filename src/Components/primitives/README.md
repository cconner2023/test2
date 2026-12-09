# UI Primitives — build-time guidelines

**Read before new component.** **never hand-roll an equivalent.** extend the primitive — don't fork a unique feature.

> Canonical deep reference lives in the palace `v2/conventions` room. This file is the
> index. Every export's signature, root class string and render branches live in
> [`SPEC.md`](./SPEC.md) beside it — read that before you write markup, and
> `.claude/Projects/audit/primitives.html` to see the load-bearing ones rendered.
> code wins — fix these files.

## The boundary (enforced)

- Every generic, reusable, presentational component lives in **`src/Components/primitives/`**.
- Import them via the alias: **`import { X } from '@/Components/primitives/X'`** — never a
  relative path. ESLint (`no-restricted-imports`) warns on relative primitive imports.
- A primitive takes **generic props and has zero store/service coupling.** If it needs a
  Zustand store, a service, Supabase, or domain vocabulary, it is *not* a primitive — it
  belongs in feature code.
- **Domain-flavored inputs are NOT primitives.** `BloodPressureInput`, `UicPinInput`,
  `FuelMeter` live in `@/Components/DomainInputs`, not here.

## Catalogue — reach for these

**Actions** — an action item is one icon button; the container it rides depends on what
it floats over. Over a surface, `ActionPill` / `HeaderPill` / `AddFab` (canvas token plus
hairline). Light themes alias the surface tokens, so mixing them only shows up in dark.
See App.css ELEVATION. A footer is NOT one of these containers: it sits inside the card
and carries no bg, hairline or opacity of its own — `Sheet` / `PaneCard` /
`SearchDropdownCard` pin it as a `shrink-0` sibling below the scroll region (`Sheet` takes
a `footer` prop; `PaneStack`, `OverlayStack` and `sheetMorph`'s `footer` part publish into
it), so footer rows read as the last rows of the card.

- `ActionRow` — **the** labelled action row: full-width, transparent, label left
  (`text-base md:text-sm`, regular weight, `text-tertiary`), 16px icon right,
  `justify-between`. Born as the property forms' "Add photo" row; every footer action row
  and every form-card action row is this one shape. `pad` defaults to the form-row
  `px-4 py-3`, `divider` adds the card hairline. Do not hand-roll it.
- `ActionButton` — icon action tile; the atom for card/footer actions. In a
  `FooterPill` LEFT slot it delegates to `ActionRow` at `useRowDensity().pad` / `press`
  (so it lines up with the card's own rows) — so secondary footer verbs read as a list,
  not a cluster of unlabelled circles. In a RIGHT slot that sits in a sheet header it
  renders as a `PillButton` (confirm/success → `accent="success"`); in menus and on cards
  it stays the icon tile. `variant="success"` is blue: it names the active-toggle state.
  A commit takes `variant="confirm"` (green, matches `PillButton accent="success"`).
- `FooterPill` — one slot of an action footer. LEFT is a row list: it publishes footer
  context (`useFooterSlot`) and stacks its children as hairline-divided rows. Takes
  destructive and secondary actions, danger first, two by convention and three at most
  (`FOOTER_ACTION_MAX`; a fourth child dev-warns) — past that use `FooterActions`, or send
  the overflow to the header ellipsis (`OverlayHeaderMenu`). RIGHT holds the single primary (or the dismiss
  X) — that one is enforced, a second child dev-warns — as our icon primitive — never a label, never a row — and takes its chrome from where
  it lands: inside a `DesktopChrome` header (the mobile `StackSheet` hands `rightFooter`
  to the Sheet's `rightContent`) it is a `HeaderPill`, so it reads as part of the sheet
  header's icon row; in a real footer (desktop `PaneCard`) it is a bare cluster of icon
  tiles — no capsule, nothing raised. `FooterSlotReset` turns both renderings off for anything mounted from
  inside a footer (`AnchoredMenu` already does it). `ActionPill` and `HeaderPill` do not
  belong in a footer slot.
- `FooterActions` — **the** action list for a footer LEFT slot. Self-consolidates by count,
  the way `OverlayActionMenu` does for a card corner: 0 → nothing, up to `FOOTER_ACTION_MAX`
  → `ActionButton` rows in a `FooterPill`, past it → one row (`collapseIcon` /
  `collapseLabel`, e.g. `Plus` / "Add step") opening an anchored list menu. Takes
  `ContextMenuItem[]`, so the same items work in a header ellipsis.
- `ActionPill` — on-surface action cluster. `placement="overlay"` rides a card's top edge
  (`-translate-y-1/2`); `placement="inline"` sits in flow. Use for custom clusters
  `OverlayActionMenu` can't express.
- `OverlayActionMenu` — **the** corner-action for a card. Self-consolidates by count:
  0 → nothing, 1 → single inline ActionButton in an overlay pill, 2+ → MoreHorizontal
  ellipsis opening an anchored menu. Never hand-roll `w-9 h-9 rounded-full` corner buttons.
- `HeaderPill` — the header icon row: a capsule on mobile, bare icons under `DesktopChrome`.
  Its `PillButton` atom is 44px on touch regardless of `compact`, 36px (32 compact) on desktop.
  A panel drawer's header right content is **add, ellipsis, close** — `HeaderPill`[add (a `Plus`
  `PillButton`, or `HeaderMenuPill icon={Plus}` for several add actions) · `HeaderMenuPill`
  ellipsis for the secondary actions · `X` `PillButton`] with `hideDefaultClose`. Settings is an
  ellipsis item, never a bare gear in the header (Property, Messages, Tracking Board).
- `AddFab` — floating add button. Its tray is `SliderRail`'s track and its button is that
  rail's thumb, so a FAB parked beside an island reads as a one-stop rail. Pass `items`
  for an add menu: the FAB opens its own `AnchoredMenu` (list layout, rising above it) —
  memoize that array. `dock` carries the positioning too: `'sticky'` as the last child of
  a pane/sheet scroller, `'pinned'` for a base surface's bottom-right corner (safe-area
  aware). Never hand-roll either wrapper, and never pair a `'sticky'` dock with a
  `PaneSurface` `minHeight` — the FAB then strands at the content's end, not the sheet's
  bottom. A terminal commit ("Finish", "Done", "Save") is this FAB, NOT a header
  `PillButton`: every write-note surface ends in one.

**Selectors**
- `SliderRail` — **the** discrete selector, horizontal or vertical. Glass track, a thumb
  that rides to the active stop, full pointer drag that live-selects across stops and snaps.
  Stops are also tappable. Exports the shared geometry (`STOP` / `THUMB` / `PAD`).
  A stop that fires an action rather than switching destination gets `momentary`, which
  makes a drag sweeping across it a no-op. `maxVisible` caps the track and scrolls the window.
  Never hand-roll a segmented selector or a chip stack — that drift is exactly what this
  primitive replaced (four recipes: the old island bar, two duplicate vertical sliders, and
  a map chip rail).
  `tone="bar"` drops the glass shell for a ComponentCard's bottom bar; `trail` hangs a
  control off the far end past a hairline (that is how a FAB parks on an island);
  `spacing` overrides the stop pitch.
- Reach it through `BottomIsland` (`stops` mode) — Training, Calendar, Property, Map,
  TC3, Messages and Admin all go through that one host, not through per-feature sliders.

**Inputs** (`@/Components/primitives/FormInputs`) — self-rowing, iOS-zoom-safe
- `TextInput` — base text field. Use even inside custom layouts via `bare` mode; never a raw `<input>`.
- `TextArea` — multi-line sibling of `TextInput` (same self-row, `rows`, optional `autoGrow`).
  Never a raw `<textarea>`; use `bare` + `inputClassName` for boxed/dense embeds.
- `PasswordInput` · `PickerInput` (long lists → overlay) · `MultiPickerInput` · `DatePickerInput` / `DatePickerCalendar` · `TimeInput`
- `CounterInput` — **the** set-value quantity field: minus / value / plus stepper, `min`
  (default 0) / `max` (value reads `n / max`; `showMax={false}` for a bare count). Never a
  raw `<input type="number">` for a small whole number — the number field remounts its
  host row on change, which drops focus and dismisses the iOS keyboard, so the sheet reads
  as closing on focus. Receipt line qty (DA2062, item picker) and 9-line patient counts use it.
- `TimePickerInput` — HHMM trigger over a scroll-snap hour/minute wheel, the picker
  counterpart to free-typed `TimeInput`. `DatePickerPane` — the standalone date surface for a
  caller that owns the open state.
- The date picker opens on a day/month/year wheel (the same `WheelColumn` as the time
  wheel); the month grid and typed `DD/MM/YYYY` entry are footer items off it, and the
  wheel's submit is a plain Check `PillButton` in the picker's `PopoverHeader`, never an
  accent circle. `DatePickerInput` is a picker (AnchoredMenu anchored to the row, chrome
  mirroring LocationPicker); `DatePickerPane` is the same body in a standalone pane. Reach
  for `DatePickerCalendar` directly only when you want the bare grid with no mode switch.
- Standalone: `SearchInput` · `HeaderSearch` (THE desktop panel search: the NavTop pill in a drawer
  header, passed as `BaseDrawer`'s `header.search`, with its results card anchored under it — a split
  view searches from its header, never from its `DesktopRail`) · `MobileSearchPill` (the mobile
  collapsing search, for a panel that covers `MobileGlobalSearch`) · `ExpandableInput` (multiline + text-expander/template
  machinery — note editors only; plain multi-line fields want `TextArea`) · `PinKeypad` · `SignaturePad`

**Containers / overlays**
- `Sheet` · `BaseDrawer` · `BottomIsland` (a `SliderRail` host — see Selectors) · `ConfirmDialog`
- `ComponentCard` — the App shell card a mobile `BaseDrawer` becomes (`mobilePanel`): draggable
  58px chrome row, pull-to-dismiss, a bottom bar a descendant claims via `useShellCard`.
- `CardMorphSheet` — an on-page card face animates its own rect up to a full-bleed shell and
  back down on close. `DrawerMount` — holds a drawer's subtree mounted 650ms so the exit runs.
- Split-panel surface: `PaneSurface` · `PaneCard` · `PaneSlot` · `PaneStack` · pane host (`paneHost.tsx`)
- Stack system: `PaneStack` · `OverlayStack` (`cardHost` morphs) · `StackBody` · `LayeredStackBody` · `useStack`
- Z tokens (`BaseOverlay.tsx`): `Z` · `STACK_BUMP` · `OverlayStackContext`
- Menus: `OverlayActionMenu` · `OverlayHeaderMenu` · `AnchoredMenu`

**Layout / structure**
- `Section` (exports `SectionCard` chrome + titled `Section`) · `ContentWrapper` · `GlassBand`
- `GradientBorderCard` / `GradientDashedBorder` — the 1px gradient hairline frame and its
  dashed empty-slot twin (what `EmptyState`'s add row draws its dash with).
- `ScanFrame` / `ScanSweepLine` / `ScanStatusPill` — the reticle, sweep line and status caption
  over a camera feed.
- `PanelFade` — ColumnA's panel motion (opacity + 12px directional shift, `PANEL_MS`) for a stack that mounts only the active panel. Replaces a per-navigation slide.
- `DesktopRail` — the desktop left rail of a rail/detail split; the detail floats as a `PaneCard` over the main pane. It holds a scroller only: the panel's search lives in the drawer header (`header.search` → `HeaderSearch`).
- `PaneHeader` — the header row for a `side="right"` detail pane: optional back, eyebrow/title/subtitle,
  `leading` slot, `actions` slot (pass a `HeaderPill`). A detail pane owns its own chrome — do NOT hoist a
  pane's title or back into the drawer header, which names the drawer, not the pane.

**Rows / lists**
- `ListItemRow` (+ `RowMoreButton`, `UnreadBadge`) · `PersonnelRow` / `PersonnelGroupBand` ·
  `TreeRow` · `TintedCard` · `AttachedDocRow` (one attached file in a form) ·
  `SwipeToDeleteRow` · `SwipeActionRow` · `useRowDensity` (the shared row pad / press / icon size)

**Feedback / status**
- `EmptyState` — `variant="card"` (SectionCard chrome + overlay ActionPill corner action) / `variant="gate"` (icon+title+subtitle access gate).
  / `variant="surface"` (concept glyph + one tertiary line, the whole column a button when
  given `onTap` — the whole-surface state, rule 18). With an `action` the card renders as the
  dashed add card (`GradientDashedBorder` + the action glyph, no title) and hands its own
  element back so the caller can anchor a menu — that one is for an empty section, not a
  whole surface.
- `ConfirmDialog` · `ErrorDisplay` (inline notice, incl. sync strip) · `TopBanner` (top-drop toast/prompt) · `ErrorPill` · `LoadingOverlay` · `LoadingSpinner` · `HudLoader` · `Skeleton`
- `Chip`

## Which wrapper when (decision guide)

**To open / overlay a thing — pick ONE, don't invent a new one:**
- `PaneSurface` / `PaneCard` (`PaneCard.tsx`) — the split-panel record / form / settings surface: lifted card over the main pane (desktop) / fit Sheet (mobile). Holds its content through the exit. **Default for a detail, create form or settings opened from a rail + main pane panel.** Use `PaneCard` alone when mobile needs a different surface (Admin's morphing sheet) or the panel is desktop-only (Calendar, Property, Map, Provider, TC3 detail cards). Never hand-roll the `absolute top-3 right-3 w-[360px]` box or wrap a detail in `SearchDropdownCard` (search results only). Placement / layering: `side`, `inset`, `zIndex`; `header={false}` + `selfScroll` when the body owns its chrome; `hidden` keeps a covered card mounted; `keepMounted` keeps a portal target alive. A non-card occupant of the same slot (a morph portal target) goes in `PaneSlot`.
  A desktop `PaneCard` with no enclosing pane host hosts its own children: a nested `PaneSurface` / `PaneStack` takes over the card (outer card hides, closing the nested view brings it back), never a second card clipped inside it. `cascadeNested` opts out of the takeover where the host card is a main content window rather than a step in a flow (WriteNotePage's note): the host stays put and the nested card cascades over it — `CASCADE_STEP` off the hanging edge, starting below the host's measured header row, so the host's title and one edge stay visible. Esc still belongs to the nested view either way.
- `PaneStack` (`PaneStack.tsx`) — anything with a search box, drill or mode toggle: a `screens` map whose body morphs between screens (wizard, row→detail, picker search, an internal step/stage/mode state machine). PaneCard on desktop (or publishes into an enclosing pane host card), StackSheet on mobile. `OverlayStack` with a `cardHost` morphs into a host card or sheet instead; without one it renders `PaneStack`.
- `Sheet` — the bottom sheet: one fit-to-content mode, mobile-first. Height follows its
  content up to `maxHeight`; a pinned `footer` rides above the iOS keyboard.
- `ConfirmDialog` — the one centered dialog: destructive / confirm / notify (centred card over the app on desktop, fit Sheet on mobile). `icon` overrides the variant glyph; `children` renders a custom body between subtitle and buttons (e.g. `SignaturePad`). A non-confirm form wants `Sheet` or `PaneCard`, not a dialog.
- `BaseDrawer` — the App-mounted draggable domain drawers (Calendar/Property/Messages/…). Not for ad-hoc surfaces.
- `AnchoredMenu` — row / point-anchored action menu (see Menus). Not a form surface.
- `Z` / `STACK_BUMP` / `OverlayStackContext` (`BaseOverlay.tsx`) — z tokens and the stacking ceiling Sheet / ConfirmDialog publish so nested surfaces clear their parent.

**Menus — pick by trigger:**
- `AnchoredMenu` — iOS "lift the row + drop a list menu beneath" clone popover; also right-click / long-press (pass a point rect when there is no row to lift).
- `OverlayActionMenu` — card corner actions; self-collapses to an ellipsis when >2.
- `OverlayHeaderMenu` — header-positioned (niche).

**Drill-down vs interrupt** — the litmus is *"does the user still need to see the parent?"*
Yes → **z-stack** (OverlayStackContext auto-stacks; use the `Z.*` tokens, never bare z literals) — confirm over a form, anchored picker, toast.
No → **morph** with `PaneStack` (or `OverlayStack` with a `cardHost`) — a deeper level of the same surface. Hand-rolled step/view/stage state machines inside one overlay are drill-downs in disguise.

## Hard rules (from the UI/UX feedback corpus)

1. **No disabled action buttons.** Render a contextual action only when it's usable; filter
   the items array before handing to `OverlayActionMenu`. No dimmed/disabled buttons.
   *Exception:* a Close/X may stay.
2. **Chips are not a filter UI.** Put filters behind a filter button → list panel. `Chip` is
   only for true segmented selectors.
3. **Toggles/selectors are never pills.** Multi-choice → flat segments in a scroll row
   (active `bg-themeblue3`, no `rounded-full`, no border container). Boolean → sliding switch
   (`w-9 h-5 rounded-full` track + knob). Pill-shaped segmented toggles have never existed here.
4. **Inline-add = `TextInput bare` + a circular add button.** The row is
   `flex items-center border-b border-primary/6` with no padding of its own (the field
   self-rows), the field wrapped in `flex-1 min-w-0`, and the button
   `shrink-0 w-9 h-9 mr-3 rounded-full bg-themeblue3 text-white flex items-center justify-center
   active:scale-95 transition-all` with `<Plus size={16} />`, rendered only while the draft is
   committable — non-empty for a free-text row, actually valid where the field has a shape
   (`AdminClinicDetail`'s UIC row waits for its 6 characters). Never a full-width text "Add" button; never a `rounded-full` pill on the field
   itself. Canonical: `WriteNotePage.tsx`, `Admin/AdminClinicDetail.tsx`.
5. **Settings rows** = icon + label + toggle rows (Grid-row pattern), not stacks of
   full-width segmented text buttons.
6. **Empty-state / card corner action** = `ActionPill placement="overlay"` riding the top
   edge. The old `absolute top-2 right-2` / `bottom-2 right-2` corner div is dead.
7. **Overflow-hidden gotcha:** an overlay-placement pill lifts its top half above the card
   border with `-translate-y-1/2`; `SectionCard`/any `overflow-hidden` chrome clips it. Make
   the corner action a **sibling** of the chrome inside a `relative` wrapper.
8. **Non-blocking prompts** over modals — prefer a dismissable banner + red-dot to a
   modal-on-login (medics muscle-dismiss modals under time pressure).
9. **No success toast after a destructive confirm** — the item disappearing is feedback enough.
10. **Form inputs self-row** (`<label className="block border-b border-primary/6 last:border-b-0">`);
    placeholder IS the label; `text-base md:text-sm` (16px mobile = no iOS auto-zoom). Don't add
    `px-4 py-3` row wrappers around a primitive in consumer code — it already self-rows.
11. **Multi-line = `TextArea`.** Raw `<textarea>` survives in exactly three places: chat
    composers (`chat-input-bar` contract), the note editors that need `ExpandableInput`'s
    expander/template machinery, and the anon intake bundle (`Components/Public/*`, firewalled
    from main-app imports — it copies the styles instead). Everywhere else, use the primitive.
12. **Edit in the card.** A record edits in place in its `PaneCard` — header carries
    Back / Save / Close. View mode shows exactly one `OverlayHeaderMenu` ellipsis with Edit
    first. Never a second surface opened to edit what is already on screen.
13. **No card inside a pane or sheet.** The pane/sheet IS the card: rows read flush on their
    own `border-t`, with no nested chrome, shadow or radius. Keep a bare `<div>` only where a
    `.map()` needs a container inside a `space-y` parent. `SectionCard` belongs to page and
    main bodies, not inside `PaneCard` / `Sheet`.
14. **Animate out as well as in.** `useOverlay` + the `surface-motion` classes; hold the
    content through the exit with `useHeldWhileOpen` so a closing surface doesn't blank its
    body mid-flight. An overlay that unmounts on close reads as a crash.
15. **Floating-control lift caps at 55svh.** A control riding above a sheet (map zoom column,
    island FAB) raises by `min(sheet height, 55svh)` of the FULL viewport — `--rest-bottom` is
    measured from the fixed viewport bottom, so the lift is viewport-space, not a fraction of
    the map shell. `SHEET_LIFT_TRANSFORM` owns the clamp. Past the cap a taller sheet simply
    covers the control; never lift it further.
16. **No counts or "All …" titles in list headers.** The header names the list, it doesn't
    tally it.
17. **Footer actions cap at three.** A footer LEFT slot is a short row list, not a palette:
    hand `FooterActions` the `ContextMenuItem[]` and it renders rows up to
    `FOOTER_ACTION_MAX` (3), then collapses the whole set into ONE row that opens an
    anchored menu (`collapseIcon`/`collapseLabel` name the collapsed row — `Plus` /
    "Add step", never a bare ellipsis for an add verb). A fourth child handed straight to
    `FooterPill` dev-warns. Four labelled rows push the body off a phone sheet, and four
    unlabelled circles are worse: `title=` never shows on iOS Safari, which has no hover.
18. **Empty states have three scopes.** A whole surface that *represents a concept* — panel,
    page, pane or sheet — matches the tracking board's: `EmptyState variant="surface"`, a
    centered concept glyph over one 10pt tertiary line, the whole column tappable (`onTap`)
    when there is something to add ("No X exist yet. Tap to add one") and inert when a filter
    narrowed it to nothing ("No matches"). An empty SECTION inside an otherwise populated
    surface takes the dashed-border add card instead (`variant="card"` + `action`). A pane or
    sheet that is an EDIT surface gets neither: its add verb is the footer action
    (`FooterActions`) and the empty body stays silent — no line repeating what the footer
    already says. Canonical: `TrackingBoard/TrackingBoardDrawer.tsx`.

## Adding a primitive

Only when the component is genuinely generic (no store/service/domain coupling) and reused,
or clearly will be. Put it in this folder, import it via `@/Components/primitives/X`, and add
a line to the catalogue above. File the durable fact in the palace `v2/conventions` room.
