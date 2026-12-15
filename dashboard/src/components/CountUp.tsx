import { useEffect, useRef, useState } from 'react';

const DURATION = 1100;

/**
 * Runs from 0 to `target` once the element scrolls into view, and from the old value to the new
 * one when it changes later. Counting and fading also run for people who turned animations off
 * in their system: nothing moves across the screen. The rise (CSS) is switched off for them.
 */
export function useCountUp<E extends Element>(target: number) {
  const ref = useRef<E>(null);
  const [seen, setSeen] = useState(false);
  const [shown, setShown] = useState(0);
  const [opacity, setOpacity] = useState(0);
  const now = useRef(0);

  useEffect(() => {
    if (seen || !ref.current) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setSeen(true));
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen]);

  useEffect(() => {
    if (!seen) return;
    const from = now.current;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(time) {
      const p = Math.min(1, Math.max(0, (time - start) / DURATION));
      now.current = p === 1 ? target : from + (target - from) * (1 - (1 - p) ** 3);
      setShown(now.current);
      setOpacity((o) => Math.max(o, Math.min(1, p * 2.5)));
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, seen]);

  return { ref, shown, seen, opacity };
}

/** A number in a card: fades and rises into place while it counts up. Screen readers get the final number only. */
export function CountUp({ value }: { value: number }) {
  const { ref, shown, seen, opacity } = useCountUp<HTMLSpanElement>(value);
  return (
    <>
      <span ref={ref} className={`inline-block ${seen ? 'animate-number-in' : ''}`} style={{ opacity }} aria-hidden>
        {Math.round(shown)}
      </span>
      <span className="sr-only">{value}</span>
    </>
  );
}
