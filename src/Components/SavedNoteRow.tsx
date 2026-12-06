import type { ReactNode } from 'react'
import { FileText } from 'lucide-react'
import { ListItemRow } from './primitives/ListItemRow'
import { ROW_META, type RowDensity } from './primitives/rowDensity'
import type { SavedNote } from '../lib/savedNotesDb'

const GLYPH_CHIP = 'w-8 h-8 shrink-0 flex items-center justify-center text-primary'
const GLYPH_TEXT = 'text-[11pt] leading-none'

export function savedNoteMeta(note: SavedNote): string {
  return [
    note.kind === 'provider' ? 'Provider' : note.dispositionType,
    new Date(note.savedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }),
  ].filter(Boolean).join(' · ')
}

export function SavedNoteGlyph({ note, density }: { note: SavedNote; density: RowDensity }) {
  return (
    <span className={GLYPH_CHIP}>
      {note.symptomIcon
        ? <span className={GLYPH_TEXT}>{note.symptomIcon}</span>
        : <FileText size={density.iconSize} />}
    </span>
  )
}

export function SavedNoteRow({ note, density, className = '', textClassName = '', right }: {
  note: SavedNote
  density: RowDensity
  className?: string
  textClassName?: string
  right?: ReactNode
}) {
  return (
    <ListItemRow
      as="div"
      className={className}
      left={<SavedNoteGlyph note={note} density={density} />}
      center={
        <div className={`min-w-0 ${textClassName}`}>
          <p className={`${density.label} font-medium text-primary truncate`}>{note.symptomText}</p>
          <p className={`${ROW_META} truncate leading-tight`}>{savedNoteMeta(note)}</p>
        </div>
      }
      right={right}
    />
  )
}
