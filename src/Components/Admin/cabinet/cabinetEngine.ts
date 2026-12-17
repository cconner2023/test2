import {
  fillet, fitCamera, footprint, ghostPath, groundAt, hull, inside, open, poly, project, ringAt, roundRect, solidPaths,
  type Camera, type Project, type Pt,
} from './isoGeometry'
import type { CabinetDrawer, CabinetFolder, CabinetModel } from './cabinetModel'

const NS = 'http://www.w3.org/2000/svg'
const W = 62
const D = 76
const SPAN = 98
const PITCH = 28
const FACE_H = 25.4
const BASE = 5
const FACE_D = 3
const WALL = 13
const LIFT = 6
const FOLDER_W = W - 16
const FOLDER_H = 18.5
const TAB_W = 13
const TAB_H = 4.6
const TAB_X = [3, 16.5, 30]
const AJAR = 9
const PEEK = 13
const EMPTY_PULL = 34
const STAGGER_MS = 45
const RESIZE_MS = 80
const MAX_TAGS = 24
const MIN_TAGS = 4
const EDGE = 12
const TRAY = 'tray'
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'
const EASE = 'cubic-bezier(.32,.72,0,1)'
const INK = 'var(--color-primary)'
const DIM = 'var(--color-tertiary)'
const HOT = 'var(--color-themeyellow)'
const PLATE = 'var(--color-themewhite)'
const ink = (pct: number) => `color-mix(in srgb, ${INK} ${pct}%, ${PLATE})`

const CSS = `
.cab path{fill:${PLATE};stroke:${ink(33)};stroke-width:1;stroke-linejoin:round;stroke-linecap:round;transition:stroke 260ms ${EASE}}
.cab path.nf,.cab path.lead,.cab .ghost path{fill:none}
.cab path.sil{stroke:${ink(48)}}
.cab path.lo{stroke:${ink(18)}}
.cab path.hi{stroke:${INK};stroke-width:1.3}
.cab path.lead{stroke:${DIM};stroke-width:.9;stroke-opacity:.6}
.cab .dot{fill:${ink(48)}}
.cab .spot{fill:${HOT}}
.cab .foot{fill:${DIM}}
.cab text{font-family:${MONO};fill:${INK};paint-order:stroke;stroke:${PLATE};stroke-width:3px;stroke-linejoin:round}
.cab text.b{font-weight:700}
.cab text.t{fill:${DIM}}
.cab text.c{text-anchor:middle}
.cab .tag{cursor:pointer;outline:none;transition:opacity 200ms}
.cab .tag rect{fill:transparent}
.cab .tag.quiet{opacity:.45}
.cab .tag.on text{font-weight:700}
.cab .tag.on path.lead{stroke:${INK};stroke-opacity:1;stroke-width:1.2}
.cab .tag.on .foot{fill:${INK}}
.cab .tag:focus-visible rect{stroke:${INK}}
.cab .mv{transition:transform 700ms ${EASE}}
.cab .file{transition:transform 420ms ${EASE},opacity 160ms}
.cab.still .mv,.cab.still .file{transition:none}
@media (prefers-reduced-motion:reduce){.cab .mv,.cab .file{transition:none}}`

export interface CabinetInput {
  model: CabinetModel
  openId: string | null
  userId: string | null
  hits: ReadonlySet<string> | null
  trayOn: boolean
  foot: number
}

export interface CabinetHandlers {
  onOpen: (clinicId: string) => void
  onShut: () => void
  onUser: (userId: string) => void
  onCluster: (clinicId: string) => void
  onMembers: (clinicId: string) => void
  onTray: () => void
  onBackdrop: () => void
}

export interface CabinetEngine {
  sync: (input: CabinetInput) => void
  peek: (clinicId: string | null, userId: string | null) => void
  destroy: () => void
}

interface FileNode { folder: CabinetFolder; y: number; g: SVGGElement; path: SVGPathElement; tip: Pt }

interface DrawerNode {
  d: CabinetDrawer
  row: number
  cab: number
  z: number
  dx: number
  P: Project
  box: SVGGElement
  files: SVGGElement
  face: SVGGElement
  sil: SVGPathElement
  tip: Pt
  shown: string
  nodes: FileNode[]
  gap: number
  out: number
  goal: number
}

interface CabNode { drawers: DrawerNode[]; notes: SVGGElement; edge: number; left: number; right: number; sign: string | null; end: number }

interface TrayNode { sil: SVGPathElement; pile: SVGGElement; hull: Pt[]; tip: Pt }

interface Sizes { phone: boolean; s: number; room: number; col: number; pull: number; font: number; row: number; chars: number }

interface Scene {
  cam: Camera
  size: Sizes
  w: number
  h: number
  base: number
  step: Pt
  rise: number
  drawers: DrawerNode[]
  cabs: CabNode[]
  byKey: Map<string, DrawerNode>
  tray: TrayNode | null
}

interface Label {
  act: string
  arg: string
  key: string
  tip: Pt
  lines: string[]
  data: string
  hot: boolean
  quiet: boolean
}

type Item = { y: number; h: number; want: number } & ({ label: Label } | { drawer: DrawerNode })

interface Over { key: string | null; user: string | null }

const NOTHING: Over = { key: null, user: null }

function mk<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent: Element): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag)
  for (const k in attrs) el.setAttribute(k, String(attrs[k]))
  parent.appendChild(el)
  return el
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function wrap(s: string, n: number, max: number): string[] {
  const lines = ['']
  for (const word of s.split(' ')) {
    const now = lines[lines.length - 1]
    if (now && `${now} ${word}`.length > n) lines.push(word)
    else lines[lines.length - 1] = `${now} ${word}`.trim()
  }
  const kept = lines.length > max ? [...lines.slice(0, max - 1), lines.slice(max - 1).join(' ')] : lines
  return kept.map(l => cut(l, n))
}

function sizesFor(w: number, h: number, n: number): Sizes {
  const phone = w < 640
  const room = phone ? 34 : 42
  const col = phone ? 116 : 196
  const font = phone ? 9.5 : 10.5
  const cap = Math.min(phone ? 1.9 : 2.9, (h - 130) / 208)
  let s = 0
  let k = 1
  for (; k < n; k++) {
    s = (w - EDGE - k * col) / (k * (room + SPAN) + room + SPAN * 0.32)
    if (s <= cap) break
  }
  if (k >= n) s = Math.min(cap, (w - 2 * EDGE - n * col) / (n * (room + SPAN)))
  s = Math.max(1.1, s)
  const chars = Math.floor((col - 26 + room * s * (phone ? 0.92 : 0.45)) / (font * 0.55 + 0.3))
  return { phone, s, room, col, pull: phone ? 48 : 60, font, row: phone ? 20 : 15, chars }
}

export function createCabinetEngine(host: HTMLElement, handlers: CabinetHandlers): CabinetEngine {
  const uid = `cab-${Math.random().toString(36).slice(2, 8)}`
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
  const svg = mk('svg', { class: 'cab', role: 'group', 'aria-label': 'Cluster cabinets' }, host)
  svg.style.display = 'block'
  let input: CabinetInput | null = null
  let scene: Scene | null = null
  let over: Over = NOTHING
  let hitSeq = 0
  let timer = 0

  const openNode = () => (input?.openId ? scene?.byKey.get(input.openId) ?? null : null)
  const hitsOf = (o: DrawerNode) => (input?.hits ? o.d.memberIds.filter(id => input!.hits!.has(id)).length : 0)
  const lineH = (z: Sizes) => z.font + 2.5

  function labelOf(o: DrawerNode, z: Sizes): Label {
    const hits = hitsOf(o)
    const filtered = !!input?.hits
    return {
      act: o.d.link ? 'link' : 'drawer',
      arg: o.d.clinicId,
      key: o.d.key,
      tip: o.tip,
      lines: wrap(o.d.name.toUpperCase(), z.chars, 2),
      data: filtered
        ? plural(hits, 'MATCH', 'MATCHES')
        : plural(o.d.memberIds.length, 'USER', 'USERS') + (o.d.link ? ` · ${o.d.clusters} CLUSTERS` : ''),
      hot: filtered ? hits > 0 : o.d.flagged > 0,
      quiet: filtered && hits === 0,
    }
  }

  function trayLabel(tray: TrayNode): Label {
    const ids = input!.model.looseIds
    const n = input!.hits ? ids.filter(id => input!.hits!.has(id)).length : ids.length
    return {
      act: TRAY, arg: '', key: TRAY, tip: tray.tip, lines: ['NO HOME CLUSTER'],
      data: input!.hits ? plural(n, 'MATCH', 'MATCHES') : plural(n, 'USER', 'USERS'),
      hot: n > 0, quiet: n === 0,
    }
  }

  function shownFolders(o: DrawerNode): CabinetFolder[] {
    const all = o.d.folders
    if (!scene || o !== openNode()) return all.slice(0, MAX_TAGS)
    const z = scene.size
    const cab = scene.cabs[o.cab]
    const labels = cab.drawers.filter(x => x !== o).map(x => labelOf(x, z))
    if (o.cab === 0 && scene.tray) labels.push(trayLabel(scene.tray))
    const taken = labels.reduce((n, l) => n + (l.lines.length + 1) * lineH(z) + 6, 0)
    const heads = new Set(all.map(f => f.sub)).size + 1
    const room = Math.floor((scene.h - 10 - input!.foot - taken - 8) / z.row) - heads
    const cap = Math.max(MIN_TAGS, Math.min(MAX_TAGS, room))
    if (all.length <= cap) return all
    return all.slice(0, cap - 1)
  }

  function fill(o: DrawerNode) {
    if (!scene) return
    const links = o.d.link ? Math.min(MAX_TAGS, o.d.clusters) : 0
    const shown = shownFolders(o)
    const sign = `${links}|${shown.map(f => f.userId).join()}`
    if (o.shown === sign) return
    o.shown = sign
    o.files.textContent = ''
    const z = scene.size
    const list: (CabinetFolder | null)[] = o.d.link ? Array.from({ length: links }, () => null) : [...shown].reverse()
    o.gap = Math.min(9.6, (z.pull - 20) / Math.max(1, list.length + 1))
    let y = D - 5
    const spots = list.map((folder, k) => {
      const spot = { folder, y, k }
      const next = list[k + 1]
      y -= folder && next && next.sub !== folder.sub ? o.gap * 1.7 : o.gap
      return spot
    })
    o.out = list.length > 0 ? Math.min(z.pull, D - y + 13) : EMPTY_PULL
    o.nodes = []
    for (const { folder, y: fy, k } of spots.reverse()) {
      const g = mk('g', { class: 'file' }, o.files)
      const t = TAB_X[k % TAB_X.length]
      const flat = (dy: number, tilt: number) => ([u, v]: Pt) => o.P(8 + u, fy + dy - v * tilt, o.z + 2 + v)
      const back = fillet([
        [0, 0], [FOLDER_W, 0], [FOLDER_W, FOLDER_H], [t + TAB_W, FOLDER_H],
        [t + TAB_W - 1.4, FOLDER_H + TAB_H], [t + 1.4, FOLDER_H + TAB_H], [t, FOLDER_H], [0, FOLDER_H],
      ], [1, 1, 2.2, 1.2, 1.6, 1.6, 1.2, 2.2])
      const path = mk('path', { d: poly(back.map(flat(0, 0.08))) }, g)
      if (o.gap * z.s > 10) {
        const front = fillet([[0, 0], [FOLDER_W, 0], [FOLDER_W, FOLDER_H - 2.6], [0, FOLDER_H - 2.6]], [1, 1, 2.2, 2.2])
        mk('path', { class: 'lo', d: poly(front.map(flat(Math.min(2.4, o.gap * 0.4), 0))) }, g)
      }
      if (folder) o.nodes.push({ folder, y: fy, g, path, tip: flat(0, 0.08)([FOLDER_W - 1, FOLDER_H - 0.6]) })
    }
  }

  function drawGhost(parent: Element, defs: Element, P: Project, i: number) {
    const ghost = ghostPath(P, roundRect(0, 0, W, D, 3), 12)
    const id = `${uid}-g${i}`
    const fade = mk('linearGradient', { id: `${id}f`, gradientUnits: 'userSpaceOnUse', x1: 0, x2: 0, y1: ghost.y0, y2: ghost.y1 }, defs)
    mk('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0.7 }, fade)
    mk('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }, fade)
    const left = P(0, D, 0)[0] - 4
    const box = { x: left, y: ghost.y0, width: P(W, 0, 0)[0] - left + 8, height: ghost.y1 - ghost.y0 }
    const mask = mk('mask', { id, maskUnits: 'userSpaceOnUse', ...box }, defs)
    mk('rect', { ...box, fill: `url(#${id}f)` }, mask)
    mk('path', { d: ghost.d }, mk('g', { class: 'ghost', mask: `url(#${id})` }, parent))
  }

  function drawSolid(parent: Element, P: Project, x0: number, y0: number, x1: number, y1: number, r: number, b: number, z0: number, z1: number) {
    const s = solidPaths(P, footprint(x0, y0, x1, y1, r, b), z0, z1)
    const sil = mk('path', { class: 'sil', d: s.sil }, parent)
    mk('path', { class: 'nf lo', d: s.crease }, parent)
    return sil
  }

  function drawDrawer(g: Element, defs: Element, P: Project, d: CabinetDrawer, row: number, cab: number, z: number, dx: number, size: Sizes): DrawerNode {
    const top = z + FACE_H
    const wallPath = (x: number) => poly([[D - size.pull - 4, z + 1.5], [D, z + 1.5], [D, z + WALL], [D - size.pull - 4, z + WALL]].map(([y, v]) => P(x, y, v)))
    const root = mk('g', {}, g)
    mk('path', { class: 'lo', d: poly(roundRect(4, z + 0.6, W - 4, top - 0.4, 1.4).map(q => P(q.u, D, q.v))) }, root)
    const mouth: Pt[] = [D, D + size.pull + 4].flatMap(y => [[4, z], [4, top], [W - 5.3, z], [W - 5.3, top]].map(([x, v]) => P(x, y, v)))
    mouth.push(P(4, D + 18, top + LIFT + 1), P(W - 5.3, D + 18, top + LIFT + 1), P(4, D + size.pull, top + LIFT + 1))
    const clip = `${uid}-c${cab}-${row}`
    mk('path', { d: poly(hull(mouth)) }, mk('clipPath', { id: clip }, defs))
    const box = mk('g', { class: 'mv' }, mk('g', { 'clip-path': `url(#${clip})` }, root))
    mk('path', { class: 'lo', d: wallPath(5.5) }, box)
    const files = mk('g', {}, box)
    mk('path', { d: wallPath(W - 5.5) }, box)
    mk('path', { class: 'nf lo', d: open([P(W - 5.5, D - size.pull, z + WALL - 1.6), P(W - 5.5, D, z + WALL - 1.6)]) }, box)
    mk('path', { class: 'nf lo', d: open([P(5.4, D, top - 0.4), P(W - 5.4, D, top - 0.4)]) }, root)

    const face = mk('g', { class: 'mv' }, root)
    const y = D + FACE_D
    const m = W / 2
    const sil = drawSolid(face, P, 2, D, W - 2, y, 1.4, 0.8, z, top)
    mk('path', { class: 'nf', d: poly(roundRect(m - 11, z + 14, m + 11, z + 21, 1.6).map(q => P(q.u, y, q.v))) }, face)
    const dots = Math.min(5, d.clusters)
    for (let k = 0; k < dots; k++) {
      const [cx, cy] = P(m + (k - (dots - 1) / 2) * 4.4, y, z + 17.5)
      mk('circle', { class: 'dot', r: size.s * 0.75, cx, cy }, face)
    }
    drawSolid(face, P, m - 10, y, m + 10, y + 3.4, 1.6, 0.8, z + 6, z + 8.6)
    return { d, row, cab, z, dx, P, box, files, face, sil, tip: P(W - 1, D, z + FACE_H / 2), shown: '', nodes: [], gap: 0, out: EMPTY_PULL, goal: 0 }
  }

  function drawTray(g: Element, P: Project, top: number, n: number): TrayNode {
    const root = mk('g', {}, g)
    const sil = drawSolid(root, P, 12, 20, 50, 60, 3.4, 1.8, top, top + 6)
    mk('path', { class: 'nf lo', d: poly(ringAt(P, footprint(12, 20, 50, 60, 3.4, 1.8)[1], top + 6)) }, root)
    const pile = mk('g', { class: 'file' }, root)
    const sheets = Math.min(5, n)
    for (let k = 0; k < sheets; k++) {
      const x = (k % 2) * 1.6
      const y = k % 3
      mk('path', { d: poly(ringAt(P, roundRect(17 + x, 25 + y, 44 + x, 54 + y, 1.6), top + 6 + k * 1.3)) }, pile)
    }
    const ring = roundRect(12, 20, 50, 60, 1, 3)
    return { sil, pile, hull: hull([...ringAt(P, ring, top), ...ringAt(P, ring, top + 6 + sheets * 1.3)]), tip: P(49, 59, top + 3) }
  }

  function build() {
    if (!input) return
    const w = host.clientWidth
    const h = host.clientHeight
    const cabinets = input.model.cabinets
    svg.textContent = ''
    scene = null
    if (!w || !h || cabinets.length === 0) return
    const keep = host.scrollLeft
    svg.classList.add('still')
    mk('style', {}, svg).textContent = CSS
    const defs = mk('defs', {}, svg)
    const world = mk('g', {}, svg)
    const size = sizesFor(w, h, cabinets.length)
    const S = size.s
    const step = (size.room + SPAN) * S + size.col
    const shift = step / (Math.SQRT2 * S)
    const tall = Math.max(...cabinets.map(c => c.drawers.length))
    const total = 2 * EDGE + cabinets.length * step
    const lead = total < w ? (w - total) / 2 + EDGE : EDGE
    const box: [number, number, number][] = [[0, 0, BASE + tall * PITCH + 14], [W, 0, 0], [W, D, 0], [0, D + size.pull, BASE]]
    const cam = fitCamera(S, box, 0, h / 2 - 12)
    cam.ox += lead + size.room * S - project(cam)(0, D, 0)[0]
    const P0 = project(cam)
    const o = P0(0, 0, 0)
    const oy = P0(0, 1, 0)
    const next: Scene = {
      cam, size, w, h, base: Math.max(w, total), step: [oy[0] - o[0], oy[1] - o[1]], rise: P0(0, 0, 1)[1] - o[1],
      drawers: [], cabs: [], byKey: new Map(), tray: null,
    }
    cabinets.forEach((cab, ci) => {
      const dx = ci * shift
      const n = cab.drawers.length
      const top = BASE + n * PITCH + 2
      const P: Project = (x, y, z) => P0(x + dx, y - dx, z)
      const g = mk('g', {}, world)
      drawGhost(g, defs, P, ci)
      drawSolid(g, P, 0, 0, W, D, 3, 1.6, 0, top)
      const foot = P(W, D, 0)
      const title = wrap(cab.title, 26, 3).map(text => ({ text, cls: 'c b' }))
      if (cab.under) title.push({ text: cut(`under ${cab.under}`, 30), cls: 'c t' })
      title.forEach(({ text, cls }, k) => {
        mk('text', { class: cls, 'font-size': size.font, x: foot[0], y: foot[1] + 12 * S + 14 + k * (size.font + 3.5) }, g).textContent = text
      })
      const drawers: DrawerNode[] = []
      for (let i = n - 1; i >= 0; i--) {
        const node = drawDrawer(g, defs, P, cab.drawers[i], i, ci, BASE + (n - 1 - i) * PITCH, dx, size)
        drawers.unshift(node)
        next.byKey.set(node.d.key, node)
      }
      next.drawers.push(...drawers)
      if (ci === 0 && input!.model.looseIds.length > 0) next.tray = drawTray(g, P, top, input!.model.looseIds.length)
      const edge = P(W, 0, 0)[0]
      next.cabs.push({ drawers, notes: mk('g', {}, g), edge, left: P(0, D, 0)[0] - size.room * S, right: edge + size.col, sign: null, end: 0 })
    })
    scene = next
    apply()
    host.scrollLeft = keep
    host.getBoundingClientRect()
    svg.classList.remove('still')
  }

  function goalOf(o: DrawerNode): number {
    const opened = openNode()
    if (o === opened) return o.out
    if (o.d.key === over.key) return PEEK
    if (input?.hits) return hitsOf(o) > 0 ? AJAR : 0
    if (opened && opened.cab === o.cab) return 0
    return o.d.flagged > 1 ? AJAR : 0
  }

  function place(items: Item[], bottom: number) {
    const at = Math.max(0, items.findIndex(it => 'drawer' in it))
    for (let i = at - 1; i >= 0; i--) items[i].y = Math.min(items[i].y, items[i + 1].y - items[i].h)
    for (let i = at + 1; i < items.length; i++) items[i].y = Math.max(items[i].y, items[i - 1].y + items[i - 1].h)
    let floor = bottom
    for (let i = items.length - 1; i >= 0; i--) {
      items[i].y = Math.min(items[i].y, floor - items[i].h)
      floor = items[i].y
    }
    let roof = 10
    for (const it of items) {
      it.y = Math.max(it.y, roof)
      roof = it.y + it.h
    }
    return roof
  }

  function notes(cab: CabNode, ci: number) {
    const { size: z, step, tray, h } = scene!
    const opened = openNode()
    const here = opened && opened.cab === ci ? opened : null
    const sign = `${here ? `${here.d.key}|${here.shown}` : ''}|${hitSeq}`
    if (cab.sign === sign) return
    const fresh = cab.sign !== null
    cab.sign = sign
    cab.notes.textContent = ''
    const x = cab.edge + 14
    const items: Item[] = []
    const addLabel = (label: Label) => {
      const height = (label.lines.length + 1) * lineH(z) + 6
      items.push({ label, h: height, want: label.tip[1], y: label.tip[1] - height / 2 })
    }
    if (ci === 0 && tray) addLabel(trayLabel(tray))

    type Row = { head: string } | { details: true } | { file: FileNode } | { more: number }
    const rows: Row[] = []
    for (const o of cab.drawers) {
      if (o !== here) { addLabel(labelOf(o, z)); continue }
      rows.push({ details: true })
      let was: string | null = null
      for (const file of o.nodes) {
        if (file.folder.sub && file.folder.sub !== was) rows.push({ head: file.folder.sub })
        was = file.folder.sub
        rows.push({ file })
      }
      if (o.d.folders.length > o.nodes.length) rows.push({ more: o.d.folders.length - o.nodes.length })
      const height = rows.length * z.row + 8
      const want = o.nodes.length > 0
        ? o.nodes.reduce((n, f) => n + f.tip[1] + step[1] * o.out, 0) / o.nodes.length
        : o.tip[1]
      items.push({ drawer: o, h: height, want, y: want - height / 2 })
    }
    cab.end = place(items, h - input!.foot)

    const tag = (act: string, arg: string, key: string, label: string, y: number, height: number, quiet: boolean, tip?: Pt, hot?: boolean) => {
      const t = mk('g', { class: `tag${quiet ? ' quiet' : ''}`, 'data-act': act, 'data-arg': arg, 'data-key': key, role: 'button', tabindex: 0, 'aria-label': label }, cab.notes)
      mk('rect', { x: x - 2, y: y - height / 2, width: z.col - 18, height, rx: 4 }, t)
      if (tip) {
        mk('path', { class: 'lead', d: open([tip, [x - 10, y], [x - 4, y]]) }, t)
        mk('circle', { class: hot ? 'spot' : 'foot', r: hot ? 2.6 : 1.4, cx: tip[0], cy: tip[1] }, t)
      }
      return t
    }
    const write = (parent: Element, cls: string, y: number, text: string, font: number) => {
      mk('text', { class: cls, x, y, 'font-size': font, 'letter-spacing': 0.3 }, parent).textContent = text
    }

    for (const it of items) {
      if ('label' in it) {
        const l = it.label
        const t = tag(l.act, l.arg, l.key, `${l.lines.join(' ')}, ${l.data}`, it.y + it.h / 2, it.h, l.quiet, l.tip, l.hot)
        const first = it.y + z.font + 1
        l.lines.forEach((line, k) => write(t, 'b', first + k * lineH(z), line, z.font))
        write(t, 't', first + l.lines.length * lineH(z), l.data, z.font - 0.5)
        continue
      }
      const o = it.drawer
      rows.forEach((r, k) => {
        const y = it.y + 4 + (k + 0.5) * z.row
        const line = y + z.font * 0.34
        if ('head' in r) {
          write(cab.notes, 't b', line, cut(r.head.toUpperCase(), z.chars), z.font - 1)
        } else if ('details' in r) {
          write(tag('cluster', o.d.clinicId, '', `${o.d.name}, cluster details`, y, z.row, false), 'b', line, 'CLUSTER DETAILS ›', z.font)
        } else if ('more' in r) {
          write(tag('members', o.d.clinicId, '', `Show ${r.more} more users`, y, z.row, false), 'b', line, `+${r.more} MORE ›`, z.font)
        } else {
          const f = r.file.folder
          const tip: Pt = [r.file.tip[0] + step[0] * o.out, r.file.tip[1] + step[1] * o.out]
          const quiet = !!input?.hits && !input.hits.has(f.userId)
          const name = !f.initial ? cut(f.surname, z.chars)
            : f.surname.length + 4 > z.chars ? cut(f.surname, z.chars) : `${f.surname}, ${f.initial}.`
          write(tag('user', f.userId, f.userId, f.label, y, z.row, quiet, tip, f.flagged), '', line, name, z.font)
        }
      })
    }
    if (fresh && !calm.matches) {
      cab.notes.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: here ? 220 : 60, fill: 'backwards' })
    }
  }

  function apply() {
    if (!scene || !input) return
    const { step, rise, tray } = scene
    const opened = openNode()
    const from = opened ?? (over.key ? scene.byKey.get(over.key) ?? null : null)
    const userId = over.user ?? input.userId
    const trayOn = over.key === TRAY || input.trayOn
    let lit = false
    for (const o of scene.drawers) {
      if (o === opened || goalOf(o) > 0) fill(o)
      const goal = goalOf(o)
      o.goal = goal
      const move = `translate(${(step[0] * goal).toFixed(2)}px,${(step[1] * goal).toFixed(2)}px)`
      const wait = from && o.cab === from.cab ? Math.abs(o.row - from.row) * STAGGER_MS : 0
      for (const el of [o.box, o.face]) {
        el.style.transitionDelay = `${wait}ms`
        el.style.transform = move
      }
      for (const f of o.nodes) {
        const on = o === opened && f.folder.userId === userId
        if (on) lit = true
        f.g.style.opacity = f.y + goal > D + 0.6 ? '1' : '0'
        f.g.style.transform = on ? `translateY(${(rise * LIFT).toFixed(1)}px)` : ''
        f.path.classList.toggle('hi', on)
      }
    }
    const bright = lit || trayOn ? null : over.key ?? input.openId
    for (const o of scene.drawers) o.sil.classList.toggle('hi', o.d.key === bright)
    if (tray) {
      tray.sil.classList.toggle('hi', trayOn)
      tray.pile.style.transform = trayOn ? `translateY(${(rise * 3).toFixed(1)}px)` : ''
    }
    scene.cabs.forEach(notes)
    svg.setAttribute('height', String(Math.max(scene.h, ...scene.cabs.map(c => c.end + input!.foot - 4))))
    svg.setAttribute('width', String(scene.base))
    const litKey = trayOn ? TRAY : lit ? userId : over.key
    for (const t of svg.querySelectorAll('.tag')) {
      const key = t.getAttribute('data-key')
      t.classList.toggle('on', !!key && key === litKey)
    }
  }

  function reveal(ci: number) {
    if (!scene) return
    const cab = scene.cabs[ci]
    const room = scene.w
    const x = host.scrollLeft
    if (cab.left >= x - 2 && cab.right <= x + room + 2) return
    const left = cab.right - cab.left > room || cab.left < x
      ? cab.left - EDGE
      : Math.min(cab.left - EDGE, cab.right - room + EDGE)
    host.scrollTo({ left, behavior: calm.matches ? 'auto' : 'smooth' })
  }

  const sweep = (o: DrawerNode, y0: number, y1: number) => {
    const ring = roundRect(2, y0, W - 2, y1, 1, 3)
    return hull([...ringAt(o.P, ring, o.z), ...ringAt(o.P, ring, o.z + FACE_H)])
  }
  const swept = (o: DrawerNode) => sweep(o, D, D + o.goal + FACE_D + 3)
  const bandOf = (o: DrawerNode) => {
    const ring = roundRect(0, 0, W, D, 1, 3)
    return hull([...ringAt(o.P, ring, o.z), ...ringAt(o.P, ring, o.z + PITCH)])
  }

  function hit(e: MouseEvent): Over {
    if (!scene) return NOTHING
    const t = (e.target as Element).closest('.tag')
    if (t) {
      const key = t.getAttribute('data-key') || null
      return t.getAttribute('data-act') === 'user' ? { key: input?.openId ?? null, user: key } : { key, user: null }
    }
    const r = svg.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    if (scene.tray && inside(scene.tray.hull, x, y)) return { key: TRAY, user: null }
    const opened = openNode()
    const held = over.key ? scene.byKey.get(over.key) : undefined
    const order = [...scene.drawers].sort((a, b) => b.cab - a.cab || a.row - b.row)
    const o = [opened, held, ...order].find(c => c && inside(swept(c), x, y)) ?? order.find(c => inside(bandOf(c), x, y))
    if (!o) return NOTHING
    let user: string | null = null
    if (o === opened && o.nodes.length > 0 && !inside(sweep(o, D + o.goal, D + o.goal + FACE_D + 3.4), x, y)) {
      const wy = groundAt(scene.cam, x, y, o.z + FOLDER_H + 2)[1] + o.dx - o.goal
      const best = o.nodes.reduce((a, b) => (Math.abs(b.y - wy) < Math.abs(a.y - wy) ? b : a))
      if (Math.abs(best.y - wy) < Math.max(8, o.gap)) user = best.folder.userId
    }
    return { key: o.d.key, user }
  }

  function setOver(next: Over) {
    if (next.key === over.key && next.user === over.user) return
    over = next
    apply()
  }

  function openDrawer(clinicId: string) {
    const o = scene?.byKey.get(clinicId)
    if (o && clinicId === input?.openId) reveal(o.cab)
    else handlers.onOpen(clinicId)
  }

  function run(act: string, arg: string) {
    if (act === 'drawer' && arg === input?.openId) handlers.onShut()
    else if (act === 'drawer' || act === 'link') openDrawer(arg)
    else if (act === 'user') handlers.onUser(arg)
    else if (act === 'cluster') handlers.onCluster(arg)
    else if (act === 'members') handlers.onMembers(arg)
    else if (act === TRAY) handlers.onTray()
  }

  const runTag = (t: Element) => run(t.getAttribute('data-act') ?? '', t.getAttribute('data-arg') ?? '')

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return
    const next = hit(e)
    host.style.cursor = next.key ? 'pointer' : ''
    setOver(next)
  }
  const onLeave = () => setOver(NOTHING)
  const onClick = (e: MouseEvent) => {
    const t = (e.target as Element).closest('.tag')
    if (t) { runTag(t); return }
    const { key, user } = hit(e)
    const o = key ? scene?.byKey.get(key) : undefined
    if (key === TRAY) run(TRAY, '')
    else if (!o) handlers.onBackdrop()
    else if (user) run('user', user)
    else run(o.d.link ? 'link' : 'drawer', o.d.clinicId)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const t = (e.target as Element).closest('.tag')
    if (!t) return
    e.preventDefault()
    runTag(t)
  }
  const onWheel = (e: WheelEvent) => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
    if (host.scrollHeight > host.clientHeight + 1 || host.scrollWidth <= host.clientWidth) return
    e.preventDefault()
    host.scrollLeft += e.deltaY
  }

  host.addEventListener('pointermove', onMove)
  host.addEventListener('pointerleave', onLeave)
  host.addEventListener('click', onClick)
  host.addEventListener('keydown', onKey)
  host.addEventListener('wheel', onWheel, { passive: false })
  const ro = new ResizeObserver(() => {
    if (!input || (scene && scene.w === host.clientWidth && scene.h === host.clientHeight)) return
    if (!scene) { build(); return }
    window.clearTimeout(timer)
    timer = window.setTimeout(build, RESIZE_MS)
  })
  ro.observe(host)

  return {
    sync(next) {
      const prev = input
      input = next
      const hitsMoved = prev?.hits !== next.hits
      if (hitsMoved) hitSeq++
      if (!prev || prev.model !== next.model) build()
      else {
        if (prev.openId !== next.openId || prev.userId !== next.userId) over = NOTHING
        apply()
      }
      if (!scene) return
      const opened = openNode()
      if (opened && prev?.openId !== next.openId) reveal(opened.cab)
      else if (hitsMoved && next.hits) {
        const first = scene.drawers.find(o => !o.d.link && hitsOf(o) > 0)
        reveal(next.trayOn || !first ? 0 : first.cab)
      }
    },
    peek(clinicId, userId) {
      const loose = !!userId && !!input?.model.looseIds.includes(userId)
      setOver({ key: loose ? TRAY : clinicId, user: userId })
    },
    destroy() {
      window.clearTimeout(timer)
      ro.disconnect()
      host.removeEventListener('pointermove', onMove)
      host.removeEventListener('pointerleave', onLeave)
      host.removeEventListener('click', onClick)
      host.removeEventListener('keydown', onKey)
      host.removeEventListener('wheel', onWheel)
      svg.remove()
    },
  }
}
