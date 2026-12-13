import type { ReactNode } from 'react';

export function Chip({ active = false, onClick, sublabel, activeClass = 'bg-themeblue3', title, className = '', children }: {
  active?: boolean;
  onClick?: () => void;
  sublabel?: ReactNode;
  activeClass?: string;
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`shrink-0 min-h-[44px] px-4 flex flex-col items-center justify-center py-2 transition-colors ${
        active ? activeClass : 'active:bg-tertiary/5'
      } ${className}`}
    >
      <span className={`${sublabel ? 'text-sm font-bold' : 'text-[10pt] font-medium'} ${active ? 'text-white' : 'text-primary'}`}>
        {children}
      </span>
      {sublabel && (
        <span className={`text-[8pt] ${active ? 'text-white/80' : 'text-tertiary'}`}>{sublabel}</span>
      )}
    </button>
  );
}

export function ChipBar({ layout = 'scroll', bordered = false, className = '', children }: {
  layout?: 'fixed' | 'scroll' | 'wrap';
  bordered?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const layoutCx = {
    fixed: 'divide-x divide-primary/6 [&>button]:flex-1 [&>button]:px-2',
    scroll: 'divide-x divide-primary/6 overflow-x-auto',
    wrap: 'flex-wrap gap-1.5 [&>button]:border [&>button]:border-primary/6',
  }[layout];

  return (
    <div
      className={`flex items-stretch ${layoutCx} ${bordered ? 'rounded-lg border border-primary/6' : ''} ${className}`}
      style={layout === 'scroll' ? { scrollbarWidth: 'none' } : undefined}
    >
      {children}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, capitalize, layout = 'scroll', activeClass, className = '' }: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  capitalize?: boolean;
  layout?: 'fixed' | 'scroll';
  activeClass?: string;
  className?: string;
}) {
  return (
    <ChipBar layout={layout} className={className}>
      {options.map((opt) => (
        <Chip
          key={opt}
          active={value === opt}
          activeClass={activeClass}
          onClick={() => onChange(opt)}
          className={capitalize ? 'capitalize' : ''}
        >
          {opt}
        </Chip>
      ))}
    </ChipBar>
  );
}
