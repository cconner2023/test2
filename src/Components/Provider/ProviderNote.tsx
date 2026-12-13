import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { EmptyState } from '@/Components/primitives/EmptyState';
import { SectionHeader } from '@/Components/primitives/Section';
import type { ImportedMedicNote } from '../ProviderDrawer';
import { medicFieldText, type MedicField } from './medicFields';
import { NoteHistorySection } from '../NoteHistorySection';
import type { NoteHistory, HistoryKey } from '../../Utilities/noteHistory';

export type ProviderSection = 'cc' | 'hpi' | 'pe' | 'assessment' | 'plan';

interface ProviderNoteProps {
  chiefComplaint: string;
  hpiNote: string;
  assessmentNote: string;
  planNote: string;
  history: NoteHistory;
  setHistory: React.Dispatch<React.SetStateAction<NoteHistory>>;
  onOpenHistory: (key: HistoryKey) => void;
  importedMedicNote: ImportedMedicNote | null;
  providerSignature: string;
  onOpenSection: (section: ProviderSection) => void;
  peSection: ReactNode;
  medicAssessmentNode?: ReactNode;
  providerAssessmentNode?: ReactNode;
  onOpenMedic: (field: MedicField) => void;
}

const CARD_CLASS = 'relative rounded-2xl border border-themeblue3/10 bg-themewhite2 overflow-hidden';

export interface NotePart {
  content: ReactNode;
  author?: string;
  amendedBy?: string;
  onEdit?: () => void;
}

export function NoteText({ text }: { text: string }) {
  return <div className="text-sm text-primary whitespace-pre-wrap max-h-64 overflow-y-auto">{text}</div>;
}

export function sameNoteAuthor(note: ImportedMedicNote | null, providerSignature: string): boolean {
  return !!note?.medicSignature && note.medicSignature === providerSignature;
}

export function medicAttribution(note: ImportedMedicNote, providerSignature: string): Pick<NotePart, 'author' | 'amendedBy'> {
  if (sameNoteAuthor(note, providerSignature)) return {};
  return {
    author: note.medicSignature,
    amendedBy: note.amended ? (note.medicAmendedBy || providerSignature || undefined) : undefined,
  };
}

function NotePartBlock({ author, amendedBy, onEdit, divided, children }: Omit<NotePart, 'content'> & { divided?: boolean; children: ReactNode }) {
  return (
    <div
      onClick={onEdit}
      className={`px-4 py-3${divided ? ' border-t border-themeblue3/10' : ''}${onEdit ? ' cursor-pointer active:scale-[0.99] transition-all' : ''}`}
    >
      {children}
      {author && (
        <p className="mt-2 text-[9pt] text-tertiary break-words">
          Signed by {author}{amendedBy ? ` · amended by ${amendedBy}` : ''}
        </p>
      )}
    </div>
  );
}

export function NotePartSection({ label, addLabel, medic, provider, onAdd, action }: {
  label: string;
  addLabel: string;
  medic?: NotePart | null;
  provider?: NotePart | null;
  onAdd?: () => void;
  action?: ReactNode;
}) {
  const body = medic || provider ? (
    <div className={CARD_CLASS}>
      {medic && (
        <NotePartBlock author={medic.author} amendedBy={medic.amendedBy} onEdit={medic.onEdit}>
          {medic.content}
        </NotePartBlock>
      )}
      {provider && (
        <NotePartBlock divided={!!medic} author={medic ? provider.author : undefined} onEdit={provider.onEdit}>
          {provider.content}
        </NotePartBlock>
      )}
    </div>
  ) : onAdd ? (
    <EmptyState title={addLabel} action={{ icon: Plus, label: addLabel, onClick: () => onAdd() }} />
  ) : null;

  return (
    <div>
      <SectionHeader action={action}>{label}</SectionHeader>
      {body}
    </div>
  );
}

export function ProviderNote({
  hpiNote,
  assessmentNote,
  planNote,
  chiefComplaint,
  history,
  setHistory,
  onOpenHistory,
  importedMedicNote,
  providerSignature,
  onOpenSection,
  peSection,
  medicAssessmentNode,
  providerAssessmentNode,
  onOpenMedic,
}: ProviderNoteProps) {
  const medic = importedMedicNote;

  const medicPart = (field: MedicField, content: ReactNode, editable = true): NotePart | null => {
    if (!medic || !content) return null;
    return {
      content,
      ...medicAttribution(medic, providerSignature),
      ...(editable ? { onEdit: () => onOpenMedic(field) } : {}),
    };
  };

  const medicTextPart = (field: MedicField): NotePart | null => {
    const text = medic ? medicFieldText(medic, field) : '';
    return medicPart(field, text ? <NoteText text={text} /> : null);
  };

  const providerPart = (value: string, section: ProviderSection): NotePart | null =>
    value.trim()
      ? { content: <NoteText text={value} />, author: providerSignature || undefined, onEdit: () => onOpenSection(section) }
      : null;

  const medicComplaint = medic?.medicChiefComplaint ?? '';

  return (
    <div className="@container/note">
      <div className="flex flex-col gap-4 md:gap-3 @4xl/note:grid @4xl/note:grid-cols-2 @4xl/note:items-start @4xl/note:gap-8">
        <div className="flex flex-col gap-4 md:gap-3 min-w-0">
          <NotePartSection
            label="Chief Complaint"
            addLabel="Add chief complaint"
            medic={medic && medicComplaint ? {
              content: <NoteText text={medicComplaint} />,
              ...medicAttribution(medic, providerSignature),
              onEdit: () => onOpenSection('cc'),
            } : null}
            provider={medicComplaint ? null : providerPart(chiefComplaint, 'cc')}
            onAdd={medicComplaint ? undefined : () => onOpenSection('cc')}
          />
          <div className="space-y-3 md:space-y-2">
            <NotePartSection
              label="History of Present Illness"
              addLabel="Add HPI"
              medic={medicTextPart('hpi')}
              provider={providerPart(hpiNote, 'hpi')}
              onAdd={() => onOpenSection('hpi')}
            />
            <NoteHistorySection value={history} onChange={setHistory} onOpenPane={onOpenHistory} />
          </div>
          {peSection}
        </div>
        <div className="flex flex-col gap-4 md:gap-3 min-w-0">
          <NotePartSection
            label="Assessment"
            addLabel="Add assessment"
            medic={medicPart('assessment', medicAssessmentNode ?? null, false)}
            provider={providerAssessmentNode
              ? { content: providerAssessmentNode, author: providerSignature || undefined }
              : providerPart(assessmentNote, 'assessment')}
            onAdd={() => onOpenSection('assessment')}
          />
          <NotePartSection
            label="Plan"
            addLabel="Add plan"
            medic={medicTextPart('plan')}
            provider={providerPart(planNote, 'plan')}
            onAdd={() => onOpenSection('plan')}
          />
        </div>
      </div>
    </div>
  );
}
