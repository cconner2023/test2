import { useEffect, useRef, type ReactNode, type TouchEventHandler } from 'react';

interface ContentWrapperProps {
    children: ReactNode;
    slideDirection?: 'left' | 'right' | '';
    swipeHandlers?: { onTouchStart: TouchEventHandler; onTouchMove: TouchEventHandler; onTouchEnd: TouchEventHandler };
    scrollable?: boolean;
    scrollResetKey?: string | number;
}

export const ContentWrapper = ({
    children,
    slideDirection = '',
    swipeHandlers,
    scrollable = false,
    scrollResetKey,
}: ContentWrapperProps) => {
    const slideClasses = {
        '': '',
        'left': 'animate-slide-in-left',
        'right': 'animate-slide-in-right'
    };

    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (ref.current) ref.current.scrollTop = 0;
    }, [scrollResetKey]);

    return (
        <div ref={ref} className={`h-full w-full ${scrollable ? 'overflow-y-auto overscroll-y-contain' : ''} ${slideClasses[slideDirection]}`} {...swipeHandlers}>
            {children}
        </div>
    );
};
