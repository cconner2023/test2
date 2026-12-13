export const ToggleSwitch = ({ checked, onClass = 'bg-themeblue3' }: { checked: boolean; onClass?: string }) => (
    <div className={`w-10 h-6 shrink-0 rounded-full relative transition-colors ${checked ? onClass : 'bg-tertiary/25'}`}>
        <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${checked ? 'translate-x-4' : 'translate-x-0.5'}`} />
    </div>
);
