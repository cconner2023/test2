
import type { MedevacRequest } from '../Types/MedevacTypes'
import { copyText } from '../Utilities/clipboardUtils'
import {
  MEDEVAC_PRECEDENCE_LABELS,
  MEDEVAC_EQUIPMENT_LABELS,
  MEDEVAC_SECURITY_LABELS,
  MEDEVAC_MARKING_LABELS,
  MEDEVAC_NATIONALITY_LABELS,
  MEDEVAC_NBC_LABELS,
  medevacPatientTotal,
  emptyMedevacRequest,
  type MedevacNationality,
} from '../Types/MedevacTypes'


export function medevacToText(req: MedevacRequest): string {
  const isWartime = req.mode !== 'peacetime'
  const lines: string[] = [`9-LINE MEDEVAC REQUEST (${isWartime ? 'WARTIME' : 'PEACETIME'})`, '']
  lines.push(`LINE 1 — PICKUP SITE: ${req.l1 || '—'}${req.l1d ? ` (${req.l1d})` : ''}`)
  lines.push(`LINE 2 — RADIO: ${req.l2f || '—'} / ${req.l2c || '—'}${req.l2s ? `-${req.l2s}` : ''}`)
  const breakdown = (Object.entries(req.l3) as [string, number][])
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${MEDEVAC_PRECEDENCE_LABELS[k as keyof typeof MEDEVAC_PRECEDENCE_LABELS]}`)
    .join(', ')
  lines.push(`LINE 3 — PATIENTS: ${medevacPatientTotal(req)} total (${breakdown || 'none'})`)
  lines.push(`LINE 4 — EQUIPMENT: ${req.l4.map(e => MEDEVAC_EQUIPMENT_LABELS[e]).join(', ')}`)
  lines.push(`LINE 5 — PATIENT TYPE: ${req.l5l} Litter / ${req.l5a} Ambulatory`)
  if (isWartime) {
    lines.push(`LINE 6 — SECURITY: ${MEDEVAC_SECURITY_LABELS[req.l6]}`)
  } else {
    const wounds = req.l6wounds ?? []
    if (wounds.length === 0) {
      lines.push('LINE 6 — WOUNDS/INJURIES: —')
    } else {
      lines.push(`LINE 6 — WOUNDS/INJURIES (${wounds.length}):`)
      wounds.forEach((w, i) => lines.push(`  ${i + 1}. ${w.text}`))
    }
  }
  let l7 = MEDEVAC_MARKING_LABELS[req.l7]
  if (req.l7 === 'C' && req.l7c) l7 += ` — ${req.l7c}`
  if (req.l7 === 'E' && req.l7o) l7 += ` — ${req.l7o}`
  lines.push(`LINE 7 — MARKING: ${l7}`)
  const l8text = (['A','B','C','D','E'] as MedevacNationality[])
    .filter(n => (req.l8[n] ?? 0) > 0)
    .map(n => `${req.l8[n]} ${MEDEVAC_NATIONALITY_LABELS[n]}`)
    .join(', ')
  lines.push(`LINE 8 — NATIONALITY: ${l8text || '—'}`)
  if (isWartime) {
    lines.push(`LINE 9 — NBC: ${MEDEVAC_NBC_LABELS[req.l9]}`)
  } else {
    lines.push(`LINE 9 — TERRAIN: ${req.l9p || '—'}`)
  }
  if (req.notes) lines.push(`\nNOTES: ${req.notes}`)
  return lines.join('\n')
}


const MEDEVAC_COMPACT_PREFIX = '9L:'

function _utf8ToB64(str: string): string {
  return btoa(
    encodeURIComponent(str).replace(/%([0-9A-F]{2})/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    )
  )
}

function _b64ToUtf8(b64: string): string {
  return decodeURIComponent(
    Array.from(atob(b64))
      .map(c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
      .join('')
  )
}

export function medevacToCompact(req: MedevacRequest): string {
  const { tc3CardId: _a, featureId: _b, overlayId: _c, ...rest } = req
  return MEDEVAC_COMPACT_PREFIX + _utf8ToB64(JSON.stringify(rest))
}

export function medevacFromCompact(str: string): MedevacRequest | null {
  try {
    const trimmed = str.trim()
    if (!trimmed.startsWith(MEDEVAC_COMPACT_PREFIX)) return null
    const parsed = JSON.parse(_b64ToUtf8(trimmed.slice(MEDEVAC_COMPACT_PREFIX.length)))
    if (typeof parsed !== 'object' || !parsed) return null
    if (typeof parsed.mode !== 'string') return null
    return { ...emptyMedevacRequest(), ...parsed } as MedevacRequest
  } catch {
    return null
  }
}


export async function copyToClipboard(text: string, label?: string): Promise<void> {
  await copyText(text, label)
}

export function printReport(title: string, text: string): void {
  const win = window.open('', '_blank')
  if (!win) return
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  win.document.write(`<!DOCTYPE html>
<html><head><title>${title}</title>
<style>
  body { font-family: 'Courier New', monospace; font-size: 11px; line-height: 1.6;
         padding: 32px 48px; color: #000; background: #fff; }
  pre { white-space: pre-wrap; word-break: break-word; margin: 0; }
  @media print { @page { margin: 1in; } }
</style>
</head><body><pre>${escaped}</pre>
<script>window.onload=function(){window.print()}<\/script>
</body></html>`)
  win.document.close()
}
