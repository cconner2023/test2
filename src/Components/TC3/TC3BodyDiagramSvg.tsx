import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Rotate3d } from 'lucide-react'
import type { TC3Marker } from '../../Types/TC3Types'
import { getBodyRegion, getRegionLabel } from '../../Utilities/bodyRegionMap'
import { markerDetail, markerGlyph, markerLabel, type MarkerGlyph } from '../../Utilities/tc3MarkerCatalog'
import { FIGURES, POTRACE, ROW, VB_H, VB_W, figureRows, type Face, type FigureGeo, type Row, type Span } from './tc3FigureGeometry'
import { ampCuts, cutForMarker, cutForPoint, detachGeoFor, geoForCut, type DetachGeo } from './tc3Amputation'

const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'
const FEATHER_BOX = 'radial-gradient(50% 50% at 50% 50%, #000 28%, rgba(0,0,0,0) 100%)'
const BACKDROP = 'radial-gradient(70% 60% at 50% 42%, color-mix(in srgb, var(--color-zone-accent) 14%, transparent), transparent 60%), var(--color-themewhite3)'
const DOTS = 'radial-gradient(color-mix(in srgb, var(--color-zone-accent) 22%, transparent) 0.9px, transparent 0.9px)'
const TURN_MS = 520

const FIG_W = Math.max(...FIGURES.map(f => f.maxX - f.minX))
const FIG_H = Math.max(...FIGURES.map(f => f.maxY - f.minY))
const GUTTER = 186
const TOP_PAD = 24
const SWITCH_ROOM = 48
const FEET_GAP = 30
const BOTTOM_PAD = 16
const SW = FIG_W + GUTTER * 2
const SH = TOP_PAD + SWITCH_ROOM + FIG_H + FEET_GAP + BOTTOM_PAD
const CX = SW / 2
const FEET_Y = TOP_PAD + SWITCH_ROOM + FIG_H
const SWITCH_Y = TOP_PAD + SWITCH_ROOM / 2
const MAX_SCALE = 0.92
const NUM_ROW = 36
const NUM_GUTTER = 24
const RING_EVERY = 6
const NAME_LH = 13
const DETAIL_LH = 11.5
const CHAR_W = 6.35
const CHIP_PAD = 9
const CHIP_GAP = 5
const CHIP_MIN_W = 78
const LABEL_ROOM = CHIP_MIN_W + 14
const FIT_MIN = 0.55
const PIN_R = 5.2
const PIN_COMPACT_R = 4.2

interface Mesh { rings: string; front: string; limb: string }

const TILT = 0.2
const MERIDIANS = 10
const YAW = 0.32

const AMP_DASH = '3 2.5'

function overlap(a: Span, b: Span): number {
  return Math.min(a[1], b[1]) - Math.max(a[0], b[0])
}

function ringArc(a: number, b: number, y: number, back: boolean): string {
  const w = (b - a) / 2
  return `M${a.toFixed(1)} ${y.toFixed(1)}A${w.toFixed(1)} ${(w * TILT).toFixed(1)} 0 0 ${back ? 1 : 0} ${b.toFixed(1)} ${y.toFixed(1)}`
}

function cutEllipse(a: number, b: number, y: number): string {
  const w = (b - a) / 2
  const r = `${w.toFixed(1)} ${(w * TILT).toFixed(1)}`
  return `M${a.toFixed(1)} ${y.toFixed(1)}A${r} 0 0 0 ${b.toFixed(1)} ${y.toFixed(1)}A${r} 0 0 0 ${a.toFixed(1)} ${y.toFixed(1)}Z`
}

function AmpMask({ id, geos, fig }: { id: string; geos: DetachGeo[]; fig: FigureGeo }) {
  const x = fig.minX - 28
  const y = fig.minY - 28
  const w = fig.maxX - fig.minX + 56
  const h = fig.maxY - fig.minY + 84
  return (
    <mask id={id} maskUnits="userSpaceOnUse" x={x} y={y} width={w} height={h}>
      <rect x={x} y={y} width={w} height={h} fill="#fff" />
      {geos.map((g, i) => <path key={i} d={g.poly} fill="#000" />)}
    </mask>
  )
}

function DetachedPart({ geo, fig, clipId }: { geo: DetachGeo; fig: FigureGeo; clipId: string }) {
  return (
    <g transform={`translate(${geo.dx.toFixed(1)} ${geo.dy.toFixed(1)})`} pointerEvents="none">
      <g clipPath={`url(#${clipId})`}>
        <path d={fig.silhouette} transform={POTRACE} className="fill-zone-accent/3" />
        <g transform={POTRACE} className="fill-zone-accent/12">
          {fig.art.map((d, i) => <path key={i} d={d} />)}
        </g>
        <path
          d={fig.silhouette}
          transform={POTRACE}
          fill="none"
          className="stroke-zone-accent/22"
          strokeWidth={1}
          strokeDasharray={AMP_DASH}
          vectorEffect="non-scaling-stroke"
        />
      </g>
      <path
        d={ringArc(geo.a, geo.b, geo.cutY, false)}
        fill="none"
        className="stroke-themeredred/28"
        strokeWidth={1}
        strokeDasharray={AMP_DASH}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  )
}

function StumpFace({ geo, hatchId }: { geo: DetachGeo; hatchId: string }) {
  return (
    <g pointerEvents="none">
      <path d={cutEllipse(geo.a, geo.b, geo.cutY)} fill={`url(#${hatchId})`} />
      <path
        d={ringArc(geo.a, geo.b, geo.cutY, true)}
        fill="none"
        className="stroke-themeredred/45"
        strokeDasharray="2 3"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={ringArc(geo.a, geo.b, geo.cutY, false)}
        fill="none"
        className="stroke-themeredred"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  )
}

function AmpHatch({ id }: { id: string }) {
  return (
    <pattern id={id} width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1={0} y1={0} x2={0} y2={4} className="stroke-themeredred/55" strokeWidth={1.1} />
    </pattern>
  )
}

function buildMesh(rows: Row[], theta: number, ringEvery: number): Mesh {
  let rings = ''
  let front = ''
  let limb = ''
  rows.forEach((r, i) => {
    if (i % ringEvery === 0) for (const [a, b] of r.spans) rings += ringArc(a, b, r.y, false)
  })
  for (let i = 0; i + 2 < rows.length; i += 2) {
    const r0 = rows[i]
    const r1 = rows[i + 2]
    for (const s0 of r0.spans) {
      let best: Span | null = null
      let bo = 0
      for (const s1 of r1.spans) {
        const o = overlap(s0, s1)
        if (o > bo) { bo = o; best = s1 }
      }
      if (!best) continue
      const c0 = (s0[0] + s0[1]) / 2
      const w0 = (s0[1] - s0[0]) / 2
      const c1 = (best[0] + best[1]) / 2
      const w1 = (best[1] - best[0]) / 2
      for (let k = 0; k < MERIDIANS; k++) {
        const al = (k / MERIDIANS) * Math.PI * 2 + theta
        const z = Math.cos(al)
        if (z <= 0) continue
        const sn = Math.sin(al)
        const seg = `M${(c0 + w0 * sn).toFixed(1)} ${(r0.y + w0 * TILT * z).toFixed(1)}L${(c1 + w1 * sn).toFixed(1)} ${(r1.y + w1 * TILT * z).toFixed(1)}`
        if (z > 0.55) front += seg
        else limb += seg
      }
    }
  }
  return { rings, front, limb }
}

function crossSection(rows: Row[], x: number, y: number): { a: number; b: number; y: number } | null {
  let best: Row | null = null
  for (const r of rows) if (!best || Math.abs(r.y - y) < Math.abs(best.y - y)) best = r
  if (!best || Math.abs(best.y - y) > ROW * 2) return null
  const sp = best.spans.find(([a, b]) => x >= a && x <= b)
  return sp ? { a: sp[0], b: sp[1], y: best.y } : null
}

function bodyEdge(rows: Row[], x: number, y: number, side: 1 | -1): number | null {
  let best: Row | null = null
  for (const r of rows) if (!best || Math.abs(r.y - y) < Math.abs(best.y - y)) best = r
  if (!best) return null
  let span: Span | null = null
  let d = Infinity
  for (const sp of best.spans) {
    const dx = x < sp[0] ? sp[0] - x : x > sp[1] ? x - sp[1] : 0
    if (dx < d) { d = dx; span = sp }
  }
  if (!span) return null
  return side > 0 ? span[1] : span[0]
}

function regionText(x: number, y: number): string {
  return getRegionLabel(getBodyRegion((x / VB_W) * 100, (y / VB_H) * 100)).toUpperCase()
}

function faceOf(m: TC3Marker): Face {
  return m.x < 50 ? 0 : 1
}

function otherFace(f: Face): Face {
  return f === 0 ? 1 : 0
}

function isTQ(m: TC3Marker): boolean {
  return m.kind === 'treatment' && m.code === 'tourniquet'
}

function projectToFace(m: TC3Marker, face: Face): [number, number] {
  const vx = (m.x / 100) * VB_W
  const vy = (m.y / 100) * VB_H
  const own = faceOf(m)
  if (own === face) return [vx, vy]
  const src = FIGURES[own]
  const dst = FIGURES[face]
  const fx = (vx - src.minX) / (src.maxX - src.minX)
  const fy = (vy - src.minY) / (src.maxY - src.minY)
  return [dst.minX + (1 - fx) * (dst.maxX - dst.minX), dst.minY + fy * (dst.maxY - dst.minY)]
}

function elapsedMin(dateTime: string, now: number): number | null {
  if (!dateTime) return null
  const t = new Date(dateTime).getTime()
  if (Number.isNaN(t)) return null
  return Math.max(0, Math.floor((now - t) / 60000))
}

function hm(min: number): string {
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`
}

function bracketFrame(x: number, y: number, h: number): string {
  const a = h * 0.36
  return [
    `M${x - h} ${y - h + a}V${y - h}H${x - h + a}`,
    `M${x + h - a} ${y - h}H${x + h}V${y - h + a}`,
    `M${x + h} ${y + h - a}V${y + h}H${x + h - a}`,
    `M${x - h + a} ${y + h}H${x - h}V${y + h - a}`,
  ].join('')
}

/**
 * Shape-coded like a map waypoint: ring = injury, band = tourniquet, diamond =
 * treatment (applied to the wound), triangle = intervention (access established
 * at the site), cross = medication, droplet = fluid (outlined) or blood product
 * (filled). One pin holds one item, so the shape IS the pin's kind.
 */
function Pin({ glyph, x, y, r, w, cls, filled, onSelect }: {
  glyph: MarkerGlyph
  x: number
  y: number
  r: number
  w: number
  cls: string
  filled?: boolean
  onSelect?: (rect: DOMRect) => void
}) {
  const hit = onSelect
    ? {
      onClick: (e: React.MouseEvent) => {
        e.stopPropagation()
        onSelect((e.currentTarget as SVGGElement).getBoundingClientRect())
      },
      style: { cursor: 'pointer', pointerEvents: 'auto' as const },
    }
    : { pointerEvents: 'none' as const }
  if (glyph === 'tq') {
    return (
      <g {...hit}>
        <rect x={x - r * 2.6} y={y - r * 1.2} width={r * 5.2} height={r * 2.4} fill="transparent" />
        <rect x={x - (r * 2.2 * w)} y={y - r * 0.45} width={r * 4.4 * w} height={r * 0.9} rx={r * 0.25} className={`fill-current ${cls}`} />
      </g>
    )
  }
  if (glyph === 'injury') {
    return (
      <g {...hit}>
        <circle cx={x} cy={y} r={r * 1.8} fill="transparent" />
        <circle cx={x} cy={y} r={r} className={`fill-themewhite3 stroke-current ${cls}`} strokeWidth={r * 0.38} />
        <circle cx={x} cy={y} r={r * 0.34} className={`fill-current ${cls}`} />
      </g>
    )
  }
  if (glyph === 'intervention') {
    const a = r * 1.15
    return (
      <g {...hit}>
        <circle cx={x} cy={y} r={r * 1.8} fill="transparent" />
        <path
          d={`M${x} ${y - a}L${x + a * 0.92} ${y + a * 0.72}H${x - a * 0.92}Z`}
          className={`fill-themewhite3 stroke-current ${cls}`}
          strokeWidth={r * 0.36}
          strokeLinejoin="round"
        />
      </g>
    )
  }
  if (glyph === 'med') {
    const a = r * 1.15
    return (
      <g {...hit}>
        <circle cx={x} cy={y} r={r * 1.8} fill="transparent" />
        <path
          d={`M${x} ${y - a}V${y + a}M${x - a} ${y}H${x + a}`}
          fill="none"
          className={`stroke-current ${cls}`}
          strokeWidth={r * 0.46}
          strokeLinecap="round"
        />
      </g>
    )
  }
  if (glyph === 'fluid') {
    const a = r * 1.25
    return (
      <g {...hit}>
        <circle cx={x} cy={y} r={r * 1.8} fill="transparent" />
        <path
          d={`M${x} ${y - a}Q${x + a * 0.92} ${y + a * 0.16} ${x} ${y + a}Q${x - a * 0.92} ${y + a * 0.16} ${x} ${y - a}Z`}
          className={`${filled ? 'fill-current' : 'fill-themewhite3'} stroke-current ${cls}`}
          strokeWidth={r * 0.34}
          strokeLinejoin="round"
        />
      </g>
    )
  }
  const d = r * 0.8
  return (
    <g {...hit}>
      <circle cx={x} cy={y} r={r * 1.8} fill="transparent" />
      <rect x={x - d} y={y - d} width={d * 2} height={d * 2} transform={`rotate(45 ${x} ${y})`} className={`fill-themewhite3 stroke-current ${cls}`} strokeWidth={r * 0.36} />
    </g>
  )
}

interface Props {
  markers?: TC3Marker[]
  editingMarker?: string | null
  /** `rect` is the tap point — the anchor for the place/edit context menu. */
  onAddMarker?: (x: number, y: number, rect: DOMRect) => void
  onEditMarker?: (id: string | null, rect?: DOMRect) => void
  readOnly?: boolean
  compact?: boolean
  numbered?: boolean
  fill?: boolean
}

export function TC3BodyDiagramSvg(props: Props) {
  return props.compact ? <CompactDiagram {...props} /> : <StageDiagram {...props} />
}

function CompactDiagram({ markers = [], onAddMarker, onEditMarker, readOnly, numbered }: Props) {
  const uid = useId().replace(/:/g, '')
  const w = 260
  const h = Math.round(w * (VB_H / VB_W))

  const cuts = useMemo(() => ampCuts(markers), [markers])
  const rows = useMemo(() => figureRows(), [])
  const detached = useMemo(
    () => [detachGeoFor(0, cuts, rows), detachGeoFor(1, cuts, rows)] as const,
    [cuts, rows],
  )
  const hasAmp = detached[0].length > 0 || detached[1].length > 0

  const place = useCallback((m: TC3Marker) => {
    const g = geoForCut(detached[faceOf(m)], cutForMarker(m, cuts))
    return {
      x: (m.x / 100) * VB_W + (g?.dx ?? 0),
      y: (m.y / 100) * VB_H + (g?.dy ?? 0),
      dead: !!g,
    }
  }, [detached, cuts])

  const handleClick = useCallback((e: React.MouseEvent<SVGPathElement>) => {
    if (readOnly || !onAddMarker) return
    const svg = e.currentTarget.ownerSVGElement
    const ctm = svg?.getScreenCTM()
    if (!svg || !ctm) return
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    const xPct = (pt.x / VB_W) * 100
    const yPct = (pt.y / VB_H) * 100
    if (cutForPoint(xPct, yPct, cuts)) return
    onAddMarker(xPct, yPct, new DOMRect(e.clientX, e.clientY, 1, 1))
  }, [readOnly, onAddMarker, cuts])

  const meshes = useMemo(() => (rows ? rows.map(r => buildMesh(r, 0, 7)) : null), [rows])

  const leaders = useMemo(() => {
    const items = markers.map((m, i) => {
      const face = faceOf(m)
      const { x, y, dead } = place(m)
      return { id: m.id, n: i + 1, x, y, ly: y, face, dead }
    })
    for (const face of [0, 1] as const) {
      let last = -Infinity
      for (const it of items.filter(i => i.face === face).sort((a, b) => a.y - b.y)) {
        it.ly = Math.max(it.y, last + NUM_ROW)
        last = it.ly
      }
    }
    return items
  }, [markers, place])

  const tqGhosts = useMemo(() => markers.filter(isTQ).map(m => {
    const far = otherFace(faceOf(m))
    const [x, y] = projectToFace(m, far)
    const g = geoForCut(detached[far], cutForMarker(m, cuts))
    return { id: m.id, x: x + (g?.dx ?? 0), y: y + (g?.dy ?? 0) }
  }), [markers, detached, cuts])

  const k = w / VB_W

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: w, height: h }}>
      <svg viewBox={`0 0 ${VB_W} ${VB_H}`} width={w} height={h} className="select-none text-primary">
        <defs>
          {FIGURES.map((f, i) => (
            <clipPath key={i} id={`${uid}-c${i}`}><path d={f.silhouette} transform={POTRACE} /></clipPath>
          ))}
          {hasAmp && <AmpHatch id={`${uid}-hatch`} />}
          {FIGURES.map((f, i) => (
            detached[i].length > 0
              ? <AmpMask key={`m${i}`} id={`${uid}-amp${i}`} geos={detached[i]} fig={f} />
              : null
          ))}
          {detached.flatMap((geos, i) => geos.map((g, j) => (
            <clipPath key={`${i}-${j}`} id={`${uid}-ac${i}-${j}`}><path d={g.poly} /></clipPath>
          )))}
        </defs>
        {FIGURES.map((f, i) => (
          <g key={i}>
            <g mask={detached[i].length > 0 ? `url(#${uid}-amp${i})` : undefined}>
              <path
                d={f.silhouette}
                transform={POTRACE}
                className={`fill-zone-accent/10 ${readOnly || !onAddMarker ? '' : 'cursor-crosshair'}`}
                onClick={handleClick}
              />
              {meshes && (
                <g clipPath={`url(#${uid}-c${i})`} pointerEvents="none" fill="none">
                  <path d={meshes[i].rings} className="stroke-zone-accent/22" vectorEffect="non-scaling-stroke" />
                  <path d={meshes[i].front} className="stroke-zone-accent/22" vectorEffect="non-scaling-stroke" />
                </g>
              )}
              <g transform={POTRACE} className="fill-zone-accent/70" pointerEvents="none">
                {f.art.map((d, ai) => <path key={ai} d={d} />)}
              </g>
              <path d={f.silhouette} transform={POTRACE} fill="none" className="stroke-zone-accent" strokeWidth={1.2} vectorEffect="non-scaling-stroke" pointerEvents="none" />
            </g>
            {detached[i].map((g, j) => (
              <g key={`d${j}`}>
                <DetachedPart geo={g} fig={f} clipId={`${uid}-ac${i}-${j}`} />
                <StumpFace geo={g} hatchId={`${uid}-hatch`} />
              </g>
            ))}
          </g>
        ))}
      </svg>
      <svg
        className="absolute inset-0 overflow-visible pointer-events-none text-primary"
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
      >
        {numbered && leaders.map(it => {
          const dir = it.face === 0 ? 1 : -1
          const colX = (it.face === 0 ? FIGURES[0].maxX + NUM_GUTTER : FIGURES[1].minX - NUM_GUTTER) * k
          const bend = colX - dir * 16 * k
          return (
            <g key={`n-${it.id}`} opacity={it.dead ? 0.4 : 1}>
              <path
                d={`M${(it.x * k).toFixed(1)} ${(it.y * k).toFixed(1)}L${bend.toFixed(1)} ${(it.ly * k).toFixed(1)}H${colX.toFixed(1)}`}
                fill="none"
                className="stroke-primary/45"
                strokeWidth={1}
              />
              <circle cx={colX} cy={it.ly * k} r={2.4} className="fill-primary/70" />
            </g>
          )
        })}
        <g opacity={0.34}>
          {tqGhosts.map(g => (
            <Pin key={`g-${g.id}`} glyph="tq" x={g.x * k} y={g.y * k} r={PIN_COMPACT_R} w={1} cls="text-primary" />
          ))}
        </g>
        {markers.map(m => {
          const pos = place(m)
          return (
            <g key={m.id} opacity={pos.dead ? 0.4 : 1}>
              <Pin
                glyph={markerGlyph(m)}
                x={pos.x * k}
                y={pos.y * k}
                r={PIN_COMPACT_R}
                w={1}
                cls="text-primary"
                filled={m.kind === 'blood'}
                onSelect={onEditMarker && !readOnly ? (rect) => onEditMarker(m.id, rect) : undefined}
              />
            </g>
          )
        })}
      </svg>
      {numbered && (
        <div className="absolute inset-0 pointer-events-none" style={{ fontFamily: MONO }}>
          {leaders.map(it => {
            const colX = (it.face === 0 ? FIGURES[0].maxX + NUM_GUTTER : FIGURES[1].minX - NUM_GUTTER) * k
            return (
              <span
                key={`hn-${it.id}`}
                className="absolute text-[11px] font-bold leading-none text-primary"
                style={{
                  left: colX,
                  top: it.ly * k,
                  opacity: it.dead ? 0.4 : 1,
                  transform: it.face === 0 ? 'translate(4px, -50%)' : 'translate(-100%, -50%)',
                  paddingRight: it.face === 0 ? 0 : 4,
                }}
              >
                {it.n}
              </span>
            )
          })}
        </div>
      )}
      </div>
      <div className="relative mt-1 h-3.5 font-mono" style={{ width: w }}>
        {FIGURES.map((f, i) => (
          <p
            key={i}
            className="absolute top-0 -translate-x-1/2 text-[8pt] font-semibold text-tertiary uppercase tracking-widest"
            style={{ left: `${(f.cx / VB_W) * 100}%` }}
          >
            {i === 0 ? 'Anterior' : 'Posterior'}
          </p>
        ))}
      </div>
    </div>
  )
}

function StageDiagram({ markers = [], editingMarker = null, onAddMarker, onEditMarker, readOnly, fill }: Props) {
  const uid = useId().replace(/:/g, '')
  const figRef = useRef<SVGGElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [faceT, setFaceT] = useState<Face>(0)
  const [f, setF] = useState(0)
  const fRef = useRef(0)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const from = fRef.current
    const to = faceT
    if (from === to) return
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / TURN_MS)
      const e = 1 - Math.pow(1 - k, 3)
      const v = from + (to - from) * e
      fRef.current = v
      setF(v)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [faceT])

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    setBox({ w: el.clientWidth, h: el.clientHeight })
    const ro = new ResizeObserver(entries => setBox({ w: entries[0].contentRect.width, h: entries[0].contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const hasTQ = markers.some(isTQ)
  useEffect(() => {
    if (!hasTQ) return
    const id = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(id)
  }, [hasTQ])

  useEffect(() => {
    if (!editingMarker) return
    const m = markers.find(x => x.id === editingMarker)
    if (m && !isTQ(m)) setFaceT(faceOf(m))
  }, [editingMarker, markers])

  const cosF = Math.cos(Math.PI * f)
  const face: Face = cosF >= 0 ? 0 : 1
  const fig = FIGURES[face]
  const settled = Math.abs(cosF) > 0.98
  const vis = Math.min(1, Math.abs(cosF) * 1.6)

  const k = box.w > 0 ? box.w / SW : 0
  const fs = k > 0
    ? Math.max(FIT_MIN, Math.min(1, (box.w - LABEL_ROOM * 2) / (FIG_W * k)))
    : 1
  const colOff = (FIG_W / 2) * fs + 10
  const sx = Math.max(0.03, Math.abs(cosF)) * Math.cos(YAW) * fs

  const figW = fig.maxX - fig.minX
  const figH = fig.maxY - fig.minY
  const figTransform = `translate(${CX} ${FEET_Y}) scale(${sx} ${fs}) translate(${-fig.cx} ${-fig.maxY})`

  const rows = useMemo(() => figureRows(), [])

  const cuts = useMemo(() => ampCuts(markers), [markers])
  const detached = useMemo(() => detachGeoFor(face, cuts, rows), [face, cuts, rows])

  const labels = useMemo(() => {
    const chipW = Math.max(CHIP_MIN_W, (SW / 2 - colOff) * k - 12)
    const items = markers.map(m => {
      const tq = isTQ(m)
      const far = faceOf(m) !== face && !tq
      const off = geoForCut(detached, cutForMarker(m, cuts))
      const [px0, py0] = projectToFace(m, face)
      const vx = px0 + (off?.dx ?? 0)
      const vy = py0 + (off?.dy ?? 0)
      const x = CX + (vx - fig.cx) * sx
      const y = FEET_Y + (vy - fig.maxY) * fs
      const side: 1 | -1 = x >= CX ? 1 : -1
      const el = tq ? elapsedMin(m.dateTime, now) : null
      const edge = far && rows ? bodyEdge(rows[face], vx, vy, side) : null
      const tipX = edge != null ? CX + (edge - fig.cx) * sx : x
      const name = markerLabel(m)
      const detail = [markerDetail(m), el != null ? `${hm(el)} elapsed` : '']
        .filter(Boolean)
        .join(' · ')
      const nameLines = Math.max(1, Math.ceil((name.length * CHAR_W) / chipW))
      const detailLines = detail ? Math.max(1, Math.ceil((detail.length * CHAR_W * 0.86) / chipW)) : 0
      const h = nameLines * NAME_LH + detailLines * DETAIL_LH + CHIP_PAD
      const yPx = y * k
      return { m, x, y, yPx, lyPx: yPx, tipX, far, side, name, detail, h, chipW, dead: !!off }
    })
    for (const side of [-1, 1]) {
      let bottom = -Infinity
      for (const it of items.filter(i => i.side === side).sort((a, b) => a.yPx - b.yPx)) {
        it.lyPx = Math.max(it.yPx, bottom + CHIP_GAP + it.h / 2)
        bottom = it.lyPx + it.h / 2
      }
    }
    return items.sort((a, b) => Number(b.far) - Number(a.far))
  }, [markers, face, fig, sx, fs, now, rows, k, colOff, detached, cuts])

  const handleBodyClick = useCallback((e: React.MouseEvent<SVGPathElement>) => {
    e.stopPropagation()
    if (readOnly || !onAddMarker || !settled) return
    const g = figRef.current
    const ctm = g?.getScreenCTM()
    if (!g || !ctm) return
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    const xPct = (pt.x / VB_W) * 100
    const yPct = (pt.y / VB_H) * 100
    if (cutForPoint(xPct, yPct, cuts)) return
    onAddMarker(xPct, yPct, new DOMRect(e.clientX, e.clientY, 1, 1))
  }, [readOnly, onAddMarker, settled, cuts])

  const select = useCallback((id: string, rect: DOMRect) => {
    onEditMarker?.(editingMarker === id ? null : id, rect)
  }, [onEditMarker, editingMarker])

  const flip = useCallback(() => setFaceT(v => (v === 0 ? 1 : 0)), [])

  const mesh = useMemo(() => (rows ? buildMesh(rows[face], Math.PI * f + YAW, RING_EVERY) : null), [rows, face, f])

  const canPlace = !readOnly && !!onAddMarker
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const handleHover = useCallback((e: React.PointerEvent<SVGPathElement>) => {
    if (!canPlace || e.pointerType === 'touch') return
    const ctm = figRef.current?.getScreenCTM()
    if (!ctm) return
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    setHover({ x: pt.x, y: pt.y })
  }, [canPlace])
  const hv = hover && settled ? hover : null
  const hvDead = !!hv && !!cutForPoint((hv.x / VB_W) * 100, (hv.y / VB_H) * 100, cuts)
  const section = hv && !hvDead && rows ? crossSection(rows[face], hv.x, hv.y) : null
  const hoverRegion = hv ? regionText(hv.x, hv.y) : ''
  const hvStage = hv && !hvDead ? [CX + (hv.x - fig.cx) * sx, FEET_Y + (hv.y - fig.maxY) * fs] as const : null

  return (
    <div
      className={`relative select-none ${
        fill ? 'h-full overflow-y-auto overflow-x-hidden' : 'h-[460px] md:h-[520px] overflow-hidden'
      }`}
      onClick={() => { if (editingMarker) onEditMarker?.(null) }}
    >
      <div
        className={
          fill
            ? 'min-h-full flex justify-center items-start'
            : 'absolute inset-0 flex justify-center items-center'
        }
      >
        <div
          ref={boxRef}
          className={`relative max-w-full ${fill ? '' : 'max-h-full'}`}
          style={{ width: SW * MAX_SCALE, height: 'auto', aspectRatio: `${SW} / ${SH}` }}
        >
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ background: BACKDROP, maskImage: FEATHER_BOX, WebkitMaskImage: FEATHER_BOX }}
          >
            <div className="absolute inset-0" style={{ backgroundImage: DOTS, backgroundSize: '14px 14px' }} />
          </div>

          <svg
            viewBox={`0 0 ${SW} ${SH}`}
            preserveAspectRatio="xMidYMid meet"
            className="absolute inset-0 w-full h-full overflow-visible block text-primary body-glitch"
          >
            <defs>
              <filter id={`${uid}-glow`} x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation={1.4} result="b" />
                <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
              <clipPath id={`${uid}-clip`}><path d={fig.silhouette} transform={POTRACE} /></clipPath>
              {detached.length > 0 && <AmpHatch id={`${uid}-hatch`} />}
              {detached.length > 0 && <AmpMask id={`${uid}-amp`} geos={detached} fig={fig} />}
              {detached.map((g, i) => (
                <clipPath key={i} id={`${uid}-ac${i}`}><path d={g.poly} /></clipPath>
              ))}
              <linearGradient id={`${uid}-rim`} x1="0" x2="1" y1="0" y2="0">
                <stop offset="0%" className="[stop-color:var(--color-zone-accent)]" stopOpacity={0.22} />
                <stop offset="22%" className="[stop-color:var(--color-zone-accent)]" stopOpacity={0} />
                <stop offset="78%" className="[stop-color:var(--color-zone-accent)]" stopOpacity={0} />
                <stop offset="100%" className="[stop-color:var(--color-zone-accent)]" stopOpacity={0.22} />
              </linearGradient>
            </defs>

            <g ref={figRef} transform={figTransform}>
              <g mask={detached.length > 0 ? `url(#${uid}-amp)` : undefined}>
                <path
                  d={fig.silhouette}
                  transform={POTRACE}
                  className={`fill-zone-accent/10 ${canPlace && settled ? (hvDead ? 'cursor-not-allowed' : 'cursor-crosshair') : ''}`}
                  onClick={handleBodyClick}
                  onPointerMove={handleHover}
                  onPointerLeave={() => setHover(null)}
                />
                <g clipPath={`url(#${uid}-clip)`} pointerEvents="none">
                  <rect x={fig.minX} y={fig.minY} width={figW} height={figH} fill={`url(#${uid}-rim)`} />
                  {mesh && (
                    <g fill="none">
                      <path d={mesh.rings} className="stroke-zone-accent/22" vectorEffect="non-scaling-stroke" />
                      <path d={mesh.limb} className="stroke-zone-accent/12" vectorEffect="non-scaling-stroke" />
                      <path d={mesh.front} className="stroke-zone-accent/30" vectorEffect="non-scaling-stroke" />
                    </g>
                  )}
                  <g>
                    <rect x={fig.minX - 4} y={-10} width={figW + 8} height={10} className="fill-zone-accent/8" />
                    <line x1={fig.minX - 4} x2={fig.maxX + 4} y1={0} y2={0} className="stroke-zone-accent/45" vectorEffect="non-scaling-stroke" />
                    <animateTransform attributeName="transform" type="translate" values={`0 ${fig.minY - 20};0 ${fig.maxY + 20}`} dur="6s" repeatCount="indefinite" />
                  </g>
                </g>
                <g transform={POTRACE} className="fill-zone-accent/70" pointerEvents="none">
                  {fig.art.map((d, ai) => <path key={ai} d={d} />)}
                </g>
                <path
                  d={fig.silhouette}
                  transform={POTRACE}
                  fill="none"
                  className="stroke-zone-accent"
                  strokeWidth={1.4}
                  vectorEffect="non-scaling-stroke"
                  filter={`url(#${uid}-glow)`}
                  pointerEvents="none"
                />
                {section && (
                  <g fill="none" pointerEvents="none">
                    <path d={ringArc(section.a, section.b, section.y, true)} className="stroke-zone-accent/40" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
                    <path d={ringArc(section.a, section.b, section.y, false)} className="stroke-zone-accent" strokeWidth={1.4} vectorEffect="non-scaling-stroke" filter={`url(#${uid}-glow)`} />
                  </g>
                )}
              </g>
              {detached.map((g, i) => (
                <g key={`amp-${i}`}>
                  <DetachedPart geo={g} fig={fig} clipId={`${uid}-ac${i}`} />
                  <StumpFace geo={g} hatchId={`${uid}-hatch`} />
                </g>
              ))}
            </g>

            {hvStage && (
              <g className="text-zone-accent" pointerEvents="none" fill="none">
                <circle cx={hvStage[0]} cy={hvStage[1]} r={9} className="stroke-current" vectorEffect="non-scaling-stroke" />
                <path
                  d={`M${hvStage[0] - 19} ${hvStage[1]}h9M${hvStage[0] + 10} ${hvStage[1]}h9M${hvStage[0]} ${hvStage[1] - 19}v9M${hvStage[0]} ${hvStage[1] + 10}v9`}
                  className="stroke-current"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            )}

          </svg>

          <svg
            className="absolute inset-0 overflow-visible pointer-events-none text-primary"
            width={box.w}
            height={box.h}
            viewBox={`0 0 ${box.w} ${box.h}`}
            style={{ opacity: vis }}
          >
            {k > 0 && labels.map(it => {
              const sel = editingMarker === it.m.id
              const dim = it.far
                ? (editingMarker && !sel ? 0.2 : 0.38)
                : (editingMarker && !sel ? 0.4 : 1) * (it.dead && !sel ? 0.45 : 1)
              const colX = (CX + it.side * colOff) * k
              const bend = colX - it.side * 18 * k
              const px = it.x * k
              const py = it.yPx
              const r = Math.max(5, PIN_R * k)
              return (
                <g key={it.m.id} opacity={dim}>
                  <path
                    d={`M${(it.tipX * k).toFixed(1)} ${py.toFixed(1)}L${bend.toFixed(1)} ${it.lyPx.toFixed(1)}H${colX.toFixed(1)}`}
                    fill="none"
                    className={sel ? 'stroke-themeyellow' : 'stroke-primary/45'}
                    strokeWidth={sel ? 1.6 : 1}
                  />
                  <circle cx={colX} cy={it.lyPx} r={2.8} className={sel ? 'fill-themeyellow' : 'fill-primary/70'} />
                  {!it.far && (
                    <Pin
                      glyph={markerGlyph(it.m)}
                      x={px}
                      y={py}
                      r={r}
                      w={sx}
                      cls={sel ? 'text-themeyellow' : 'text-primary'}
                      filled={it.m.kind === 'blood'}
                      onSelect={onEditMarker ? (rect) => select(it.m.id, rect) : undefined}
                    />
                  )}
                  {sel && !it.far && (
                    <g className="text-themeyellow">
                      <path
                        d={bracketFrame(px, py, r * 2.5)}
                        fill="none"
                        className="stroke-current"
                        strokeWidth={2.4}
                        strokeLinecap="round"
                      />
                      <circle cx={px} cy={py} r={r * 1.83} fill="none" className="stroke-current" strokeWidth={1.6} opacity={0.95} />
                      <circle cx={px} cy={py} r={r * 3.65} fill="none" className="stroke-current" strokeWidth={1} strokeDasharray="1.5 4" opacity={0.4} />
                      <circle cx={px} cy={py} r={r * 1.83} fill="none" className="stroke-current" strokeWidth={1.6} opacity={0}>
                        <animate attributeName="r" values={`${r * 1.83};${r * 6.5}`} dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.22 1 0.36 1" keyTimes="0;1" />
                        <animate attributeName="opacity" values="0.9;0" dur="1.8s" repeatCount="indefinite" />
                      </circle>
                    </g>
                  )}
                </g>
              )
            })}
          </svg>

          <div className="absolute inset-0 pointer-events-none" style={{ opacity: vis, fontFamily: MONO }}>
            {k > 0 && labels.map(it => {
              const sel = editingMarker === it.m.id
              const dim = it.far
                ? (editingMarker && !sel ? 0.2 : 0.38)
                : (editingMarker && !sel ? 0.4 : 1) * (it.dead && !sel ? 0.45 : 1)
              const colX = (CX + it.side * colOff) * k
              return (
                <button
                  key={it.m.id}
                  type="button"
                  disabled={!onEditMarker}
                  onClick={(e) => {
                    e.stopPropagation()
                    select(it.m.id, (e.currentTarget as HTMLButtonElement).getBoundingClientRect())
                  }}
                  className={`absolute rounded-[3px] px-1.5 py-[3px] transition-colors ${
                    onEditMarker ? 'pointer-events-auto cursor-pointer' : ''
                  } ${it.side > 0 ? 'text-left border-l-2' : 'text-right border-r-2'} ${
                    sel ? 'border-themeyellow bg-themeyellow/16' : 'border-transparent'
                  }`}
                  style={{
                    left: colX,
                    top: it.lyPx,
                    width: it.chipW,
                    opacity: dim,
                    transform: it.side > 0 ? 'translateY(-50%)' : 'translate(-100%, -50%)',
                  }}
                >
                  <span
                    className="block font-semibold leading-[1.18] text-primary"
                    style={{ fontSize: sel ? 11.5 : 10.5, letterSpacing: '0.01em' }}
                  >
                    {it.name}
                  </span>
                  {it.detail && (
                    <span className="block leading-[1.15] text-tertiary" style={{ fontSize: 9.5 }}>
                      {it.detail}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            aria-label={faceT === 0 ? 'Show posterior' : 'Show anterior'}
            onClick={(e) => { e.stopPropagation(); flip() }}
            className="absolute w-9 h-9 -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center text-tertiary active:scale-95 transition-all"
            style={{ left: '50%', top: `${(SWITCH_Y / SH) * 100}%` }}
          >
            <Rotate3d size={20} strokeWidth={2} />
          </button>
        </div>
      </div>

      <div className="absolute top-3 left-3.5 pointer-events-none" style={{ fontFamily: MONO }}>
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.15em] text-tertiary">
          {face === 0 ? 'Anterior' : 'Posterior'}
        </p>
        {hoverRegion && (
          <p className={`text-[11px] font-bold tracking-[0.1em] ${hvDead ? 'text-themeredred' : 'text-primary'}`}>
            {hvDead ? `${hoverRegion} · DETACHED` : hoverRegion}
          </p>
        )}
      </div>
    </div>
  )
}
