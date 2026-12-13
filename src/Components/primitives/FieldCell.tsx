import type { ReactNode } from 'react';
import { INSET } from '@/Components/primitives/rowDensity';

export function FieldCell({ label, labelNode, hint, hintClass = 'text-tertiary', bare, className = '', children }: {
  label?: string;
  labelNode?: ReactNode;
  hint?: ReactNode;
  hintClass?: string;
  bare?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`flex flex-col gap-0.5 ${INSET} py-2 ${bare ? '' : 'border-b border-primary/6 last:border-0'} ${className}`}>
      <div className="flex items-baseline justify-between gap-2 min-w-0">
        {labelNode ?? <FieldLabel>{label}</FieldLabel>}
        {hint && <span className={`text-[8.5pt] font-medium truncate ${hintClass}`}>{hint}</span>}
      </div>
      {children}
    </div>
  );
}

export function FieldLabel({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <span className={`text-[9pt] font-semibold text-tertiary uppercase tracking-widest shrink-0 ${className}`}>
      {children}
    </span>
  );
}

export function FieldGrid({ cols = 2, className = '', children }: {
  cols?: 1 | 2;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`grid overflow-hidden -mb-px [&>*]:border-b [&>*]:border-primary/6 ${
        cols === 2 ? 'grid-cols-2 [&>*:nth-child(odd)]:border-r' : 'grid-cols-1'
      } ${className}`}
    >
      {children}
    </div>
  );
}
