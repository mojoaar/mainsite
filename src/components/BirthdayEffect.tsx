'use client';

import { useEffect, useState, type CSSProperties } from 'react';

const COLORS = [
  '#f97316',
  '#facc15',
  '#22c55e',
  '#3b82f6',
  '#ec4899',
  '#a855f7',
  '#5eead4',
];

function isBirthday(dob: string | null): boolean {
  if (!dob) return false;
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(dob.trim());
  if (!match) return false;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const now = new Date();
  return now.getMonth() + 1 === month && now.getDate() === day;
}

export function BirthdayEffect({ dob }: { dob: string | null }) {
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!isBirthday(dob)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const startTimer = window.setTimeout(() => setActive(true), 0);
    const endTimer = window.setTimeout(() => setActive(false), 8000);
    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(endTimer);
    };
  }, [dob]);

  if (!active) return null;

  const pieces = Array.from({ length: 56 }, (_, index) => {
    const left = (index * 37) % 100;
    const drift = ((index * 53) % 160) - 80;
    const delay = (index % 16) * 140;
    const duration = 2600 + ((index * 211) % 1800);
    const rotate = (index * 47) % 360;
    const style = {
      '--x': left + '%',
      '--drift': drift + 'px',
      '--delay': delay + 'ms',
      '--duration': duration + 'ms',
      '--rotate': rotate + 'deg',
      '--color': COLORS[index % COLORS.length],
    } as CSSProperties;
    return <span key={index} className="birthday-fx__piece" style={style} />;
  });

  return (
    <div className="birthday-fx" aria-hidden="true">
      {pieces}
    </div>
  );
}
