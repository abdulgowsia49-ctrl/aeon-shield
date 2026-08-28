/**
 * Project Aeon-Shield — Magnetic Velocity Cursor
 *
 * Custom dual-ring cursor with momentum lag, velocity stretching,
 * and magnetic snapping to interactive hover targets.
 */

import React, { useEffect, useRef, useState } from 'react';

export default function MagneticCursor() {
    const dotRef = useRef(null);
    const ringRef = useRef(null);

    const mousePos = useRef({ x: -100, y: -100 });
    const ringPos = useRef({ x: -100, y: -100 });
    const velocity = useRef({ x: 0, y: 0 });

    const [isHovered, setIsHovered] = useState(false);
    const [isVisible, setIsVisible] = useState(false);

    useEffect(() => {
        const handleMouseMove = (e) => {
            if (!isVisible) setIsVisible(true);

            // Compute mouse velocity
            velocity.current.x = e.clientX - mousePos.current.x;
            velocity.current.y = e.clientY - mousePos.current.y;

            mousePos.current = { x: e.clientX, y: e.clientY };

            // Update dot instantly
            if (dotRef.current) {
                dotRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
            }

            // Check if hovering interactive target
            const target = e.target.closest('button, a, [data-hover], .interactive');
            setIsHovered(!!target);
        };

        const handleMouseLeave = () => setIsVisible(false);

        window.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseleave', handleMouseLeave);

        let animationFrame;
        const animate = () => {
            // Lerp ring position to mouse position (momentum lag)
            const ease = 0.18;
            ringPos.current.x += (mousePos.current.x - ringPos.current.x) * ease;
            ringPos.current.y += (mousePos.current.y - ringPos.current.y) * ease;

            // Calculate velocity stretch & angle
            const speed = Math.hypot(velocity.current.x, velocity.current.y);
            const stretch = Math.min(1.4, 1 + speed * 0.015);
            const angle = Math.atan2(velocity.current.y, velocity.current.x) * (180 / Math.PI);

            if (ringRef.current) {
                const scale = isHovered ? 2.2 : 1;
                ringRef.current.style.transform = `translate3d(${ringPos.current.x}px, ${ringPos.current.y}px, 0) rotate(${angle}deg) scale(${scale * stretch}, ${scale / stretch})`;
            }

            // Friction decay on velocity
            velocity.current.x *= 0.85;
            velocity.current.y *= 0.85;

            animationFrame = requestAnimationFrame(animate);
        };

        animationFrame = requestAnimationFrame(animate);

        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseleave', handleMouseLeave);
            cancelAnimationFrame(animationFrame);
        };
    }, [isHovered, isVisible]);

    if (!isVisible) return null;

    return (
        <div className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden select-none">
            {/* Center Micro Dot */}
            <div
                ref={dotRef}
                className="absolute top-0 left-0 -mt-1 -ml-1 w-2 h-2 rounded-full bg-[#00ffcc] shadow-[0_0_8px_#00ffcc] transition-opacity duration-150"
            />

            {/* Velocity Ring */}
            <div
                ref={ringRef}
                className={`absolute top-0 left-0 -mt-5 -ml-5 w-10 h-10 rounded-full border ${isHovered
                        ? 'border-[#ff0055] bg-[#ff0055]/10 shadow-[0_0_20px_rgba(255,0,85,0.4)]'
                        : 'border-[#00ffcc]/60 shadow-[0_0_12px_rgba(0,255,204,0.2)]'
                    } transition-colors duration-200 flex items-center justify-center`}
            >
                {/* Crosshair accents */}
                <div className="w-1 h-1 rounded-full bg-[#00ffcc]/40" />
            </div>
        </div>
    );
}
