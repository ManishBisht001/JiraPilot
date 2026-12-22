import { useEffect, useRef, useState } from 'react';

function useElementWidth(initialWidth) {
    const elementRef = useRef(null);
    const [width, setWidth] = useState(initialWidth);

    useEffect(() => {
        const element = elementRef.current;
        if (!element) return undefined;

        const measure = () => {
            const measuredWidth = Math.floor(element.getBoundingClientRect().width);
            if (measuredWidth > 0) setWidth((current) => current === measuredWidth ? current : measuredWidth);
        };
        measure();

        if (typeof ResizeObserver === 'function') {
            const observer = new ResizeObserver(measure);
            observer.observe(element);
            return () => observer.disconnect();
        }

        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, []);

    return [elementRef, width];
}

export default useElementWidth;
