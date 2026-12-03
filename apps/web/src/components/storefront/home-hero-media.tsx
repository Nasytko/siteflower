'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';

type Props = {
  imageUrl: string;
  alt: string;
};

/**
 * Full-bleed hero photo with a soft pointer parallax.
 * Disabled when the user prefers reduced motion.
 */
export function HomeHeroMedia({ imageUrl, alt }: Props) {
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduce.matches) return;

    let raf = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;

    const tick = () => {
      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      frame.style.setProperty('--hx', `${currentX.toFixed(2)}px`);
      frame.style.setProperty('--hy', `${currentY.toFixed(2)}px`);
      raf = window.requestAnimationFrame(tick);
    };

    const onMove = (event: PointerEvent) => {
      const rect = frame.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const nx = (event.clientX - rect.left) / rect.width - 0.5;
      const ny = (event.clientY - rect.top) / rect.height - 0.5;
      targetX = nx * 18;
      targetY = ny * 12;
    };

    const onLeave = () => {
      targetX = 0;
      targetY = 0;
    };

    frame.addEventListener('pointermove', onMove);
    frame.addEventListener('pointerleave', onLeave);
    raf = window.requestAnimationFrame(tick);

    return () => {
      frame.removeEventListener('pointermove', onMove);
      frame.removeEventListener('pointerleave', onLeave);
      window.cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div ref={frameRef} className="sf-hh__media">
      <Image
        src={imageUrl}
        alt={alt}
        fill
        priority
        fetchPriority="high"
        sizes="100vw"
        className="sf-hh__photo object-cover"
      />
    </div>
  );
}
