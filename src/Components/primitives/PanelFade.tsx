import { useLayoutEffect, useRef, type ReactNode, type TouchEventHandler } from 'react';
import { PANEL_SHIFT_PX, PANEL_TRANSITION } from '@/Hooks/useColumnSwipe';

interface PanelFadeProps {
    children: ReactNode;
    motionKey: string | number;
    direction?: 'forward' | 'back';
    className?: string;
    swipeHandlers?: { onTouchStart: TouchEventHandler; onTouchMove: TouchEventHandler; onTouchEnd: TouchEventHandler };
}

export const PanelFade = ({ children, motionKey, direction = 'forward', className = '', swipeHandlers }: PanelFadeProps) => {
    const ref = useRef<HTMLDivElement>(null);
    const directionRef = useRef(direction);
    directionRef.current = direction;

    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        el.style.transition = 'none';
        el.style.opacity = '0';
        el.style.transform = `translateX(${directionRef.current === 'back' ? -PANEL_SHIFT_PX : PANEL_SHIFT_PX}px)`;
        const id = requestAnimationFrame(() => {
            el.style.transition = PANEL_TRANSITION;
            el.style.opacity = '1';
            el.style.transform = 'translateX(0)';
        });
        return () => cancelAnimationFrame(id);
    }, [motionKey]);

    return (
        <div ref={ref} className={`h-full w-full motion-reduce:!transition-none ${className}`} {...swipeHandlers}>
            {children}
        </div>
    );
};
