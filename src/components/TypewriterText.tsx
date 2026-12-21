'use client';

import { useEffect, useRef } from 'react';

const CHAR_INTERVAL_MS = 38;
const CURSOR_HOLD_MS = 3000;

export function TypewriterText({ text }: { text: string }) {
  const textRef = useRef<HTMLSpanElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = textRef.current;
    const caret = caretRef.current;
    if (!el) return;

    caret?.style.removeProperty('display');
    el.textContent = text;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      caret?.style.setProperty('display', 'none');
      return;
    }

    el.textContent = '';
    let index = 0;
    let caretTimer: number | null = null;
    const timer = window.setInterval(() => {
      index += 1;
      el.textContent = text.slice(0, index);
      if (index >= text.length) {
        window.clearInterval(timer);
        caretTimer = window.setTimeout(() => {
          caret?.style.setProperty('display', 'none');
        }, CURSOR_HOLD_MS);
      }
    }, CHAR_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
      if (caretTimer !== null) window.clearTimeout(caretTimer);
    };
  }, [text]);

  return (
    <>
      <span className="sr-only">{text}</span>
      <span ref={textRef} className="or-terminal__text" aria-hidden="true">
        {text}
      </span>
      <span ref={caretRef} className="or-terminal__caret" aria-hidden="true" />
    </>
  );
}
