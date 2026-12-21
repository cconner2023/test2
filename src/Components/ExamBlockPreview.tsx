import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { TextInput } from '@/Components/primitives/FormInputs';
import type { PEBlock, PEFinding, Laterality } from '../Data/PhysicalExamData';
import { isSpecifyLabel, specifyHint, stripSpecify } from '../Data/PhysicalExamData';

type SystemStatus = 'not-examined' | 'normal' | 'abnormal';

interface ItemState {
  status: SystemStatus;
  selectedNormals: string[];
  selectedAbnormals: string[];
  specifyDetails?: Record<string, string>;
  findings: string;
  laterality?: Laterality;
}

export function splitCustomFindings(findings: string): string[] {
  return findings.split(';').map(s => s.trim()).filter(Boolean);
}

export function addCustomFinding(findings: string, text: string): string {
  return [...splitCustomFindings(findings), text.trim()].join('; ');
}

export function removeCustomFinding(findings: string, index: number): string {
  return splitCustomFindings(findings).filter((_, i) => i !== index).join('; ');
}

const LATERALITY_OPTIONS: { value: Laterality; label: string }[] = [
  { value: 'left', label: 'L' },
  { value: 'right', label: 'R' },
  { value: 'bilateral', label: 'BILAT' },
];

interface ExamBlockPreviewProps {
  block: PEBlock;
  state: ItemState;
  filter?: string;
  onToggleNormal: (findingKey: string) => void;
  onToggleAbnormal: (abnormalKey: string) => void;
  onSpecifyChange?: (abnormalKey: string, value: string) => void;
  onAllNormal?: () => void;
  onAllAbnormal?: () => void;
  onLateralityChange?: (lat: Laterality) => void;
  onRemoveCustom?: (index: number) => void;
  onAddCustom?: (text: string) => void;
}

export const ExamBlockPreview: React.FC<ExamBlockPreviewProps> = ({
  block,
  state,
  filter = '',
  onToggleNormal,
  onToggleAbnormal,
  onSpecifyChange,
  onAllNormal,
  onAllAbnormal,
  onLateralityChange,
  onRemoveCustom,
  onAddCustom,
}) => {
  const [draft, setDraft] = useState('');
  const lowerFilter = filter.toLowerCase();
  const customs = splitCustomFindings(state.findings)
    .map((label, index) => ({ label, index }))
    .filter(c => !lowerFilter || c.label.toLowerCase().includes(lowerFilter));
  const submitDraft = () => {
    const text = draft.trim();
    if (!text || !onAddCustom) return;
    onAddCustom(text);
    setDraft('');
  };
  const filtered = lowerFilter
    ? block.findings.filter((f: PEFinding) => {
        if (f.normal && f.normal.toLowerCase().includes(lowerFilter)) return true;
        if (f.abnormals.some(a => a.label.toLowerCase().includes(lowerFilter))) return true;
        return false;
      })
    : block.findings;

  return (
    <div>
      {block.lateral && onLateralityChange && (
        <div className="flex gap-1 py-2 pl-(--inset-l) pr-(--inset-r) border-b border-tertiary/10">
          {LATERALITY_OPTIONS.map(opt => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onLateralityChange(opt.value)}
              className={`px-3 py-1 text-[10pt] rounded-full transition-colors active:scale-95 ${
                state.laterality === opt.value
                  ? 'bg-themeblue3 text-white'
                  : 'bg-themewhite3 text-secondary'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
      {filtered.length > 0 || customs.length > 0 ? (
        <div className="border-b border-tertiary/10">
          {(onAllNormal || onAllAbnormal) && (
            <div className="grid grid-cols-[7rem_1fr] border-b border-tertiary/10">
              <button
                type="button"
                onClick={onAllNormal}
                className="text-left pl-(--inset-l) pr-3 py-2 active:bg-tertiary/5 transition-colors"
              >
                <span className="text-[9pt] font-medium text-secondary">All Normal</span>
              </button>
              <button
                type="button"
                onClick={onAllAbnormal}
                className="text-left pl-3 pr-(--inset-r) py-2 border-l border-tertiary/10 active:bg-tertiary/5 transition-colors"
              >
                <span className="text-[9pt] font-medium text-secondary">All Abnormal</span>
              </button>
            </div>
          )}
          {filtered.map((finding: PEFinding, i: number) => {
            const abnormalCount = Math.max(finding.abnormals.length, 1);
            const hasNormal = !!finding.normal;

            return (
              <div
                key={finding.key}
                className={`grid grid-cols-[7rem_1fr] ${i > 0 ? 'border-t border-tertiary/10' : ''}`}
              >
                {hasNormal ? (
                  <button
                    type="button"
                    onClick={() => onToggleNormal(finding.key)}
                    className={`text-left pl-(--inset-l) pr-3 py-1.5 transition-colors ${
                      state.selectedNormals.includes(finding.key)
                        ? 'bg-themegreen/10'
                        : 'active:bg-tertiary/5'
                    }`}
                    style={{ gridRow: `span ${abnormalCount}` }}
                  >
                    <span className="text-[9pt] text-secondary">
                      {finding.normal}
                    </span>
                  </button>
                ) : (
                  <div style={{ gridRow: `span ${abnormalCount}` }} />
                )}

                {finding.abnormals.length > 0 ? (
                  finding.abnormals.map((ab, j) => {
                    const selected = state.selectedAbnormals.includes(ab.key);
                    const isSpecify = isSpecifyLabel(ab.label);
                    const showSpecify = selected && isSpecify;
                    return (
                      <div
                        key={ab.key}
                        className={`border-l border-tertiary/10 ${j > 0 ? 'border-t border-tertiary/10' : ''} ${
                          selected ? 'bg-themeredred/10' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onToggleAbnormal(ab.key)}
                          className={`w-full text-left pl-3 pr-(--inset-r) py-1.5 transition-colors ${
                            selected ? '' : 'active:bg-tertiary/5'
                          }`}
                        >
                          <span className="text-[9pt] text-secondary">
                            {isSpecify ? stripSpecify(ab.label) : ab.label}
                          </span>
                        </button>
                        {showSpecify && onSpecifyChange && (
                          <div className="border-t border-tertiary/10" onClick={(e) => e.stopPropagation()}>
                            <TextInput
                              bare
                              value={state.specifyDetails?.[ab.key] ?? ''}
                              onChange={(v) => onSpecifyChange(ab.key, v)}
                              placeholder={specifyHint(ab.label)}
                              ariaLabel={ab.label}
                              inputClassName="w-full bg-transparent pl-3 pr-(--inset-r) py-1.5 text-[9pt] text-primary placeholder:text-tertiary placeholder:text-[9pt] focus:outline-none"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="border-l border-tertiary/10" />
                )}
              </div>
            );
          })}
          {customs.map(({ label, index }) => (
            <div key={`custom-${index}`} className="grid grid-cols-[7rem_1fr] border-t border-tertiary/10">
              <div />
              <div className="border-l border-tertiary/10 bg-themeredred/10 flex items-center">
                <span className="flex-1 min-w-0 px-3 py-1.5 text-[9pt] text-secondary break-words">{label}</span>
                {onRemoveCustom && (
                  <button
                    type="button"
                    onClick={() => onRemoveCustom(index)}
                    className="shrink-0 w-7 h-7 mr-1 flex items-center justify-center rounded-full text-tertiary active:scale-95 transition-all"
                    aria-label="Remove custom finding"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="pl-(--inset-l) pr-(--inset-r) py-3 text-[9pt] text-secondary italic">No matches</p>
      )}
      {onAddCustom && (
        <div className="flex items-center">
          <div className="flex-1 min-w-0">
            <TextInput
              bare
              value={draft}
              onChange={setDraft}
              placeholder="Add custom finding..."
              inputClassName="w-full bg-transparent pl-(--inset-l) pr-(--inset-r) py-1.5 text-[9pt] text-primary placeholder:text-tertiary placeholder:text-[9pt] focus:outline-none"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submitDraft(); } }}
            />
          </div>
          {draft.trim() && (
            <button
              type="button"
              onClick={submitDraft}
              className="shrink-0 w-9 h-9 mr-2 flex items-center justify-center rounded-full bg-themeblue3 text-white active:scale-95 transition-all"
              aria-label="Add custom finding"
            >
              <Plus size={16} />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
