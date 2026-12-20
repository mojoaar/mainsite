'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  seasonalEffectFor,
  type SeasonalEffect as Effect,
} from '../lib/seasonal';
import { useSeasonalEffectsEnabled } from './useSeasonalEffects';

type Flake = {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  sway: number;
  swaySpeed: number;
  alpha: number;
};

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  decay: number;
  color: string;
  size: number;
};

const FIREWORK_SCHEDULE = [0, 260, 520, 820, 1150, 1450, 1800];
const FIREWORK_COLORS = [
  '#7c6af7',
  '#34d399',
  '#fbbf24',
  '#f472b6',
  '#38bdf8',
  '#ffffff',
];

function subscribeNoop() {
  return () => {};
}

function subscribeReducedMotion(callback: () => void) {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)');
  query.addEventListener('change', callback);
  return () => query.removeEventListener('change', callback);
}

function getClientEffect(): Effect | null {
  return seasonalEffectFor(new Date());
}

function getReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getServerNull(): null {
  return null;
}

function getServerFalse(): boolean {
  return false;
}

export function SeasonalEffect({
  active,
  defaultEnabled = true,
}: {
  active: boolean;
  defaultEnabled?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clientEffect = useSyncExternalStore(
    subscribeNoop,
    getClientEffect,
    getServerNull,
  );
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getServerFalse,
  );
  const [finished, setFinished] = useState(false);
  const effectsEnabled = useSeasonalEffectsEnabled(defaultEnabled);
  const effect =
    active && effectsEnabled && !reducedMotion && !finished
      ? clientEffect
      : null;

  useEffect(() => {
    if (!effect) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let stopped = false;
    let raf = 0;
    let lastFrame = performance.now();
    let burstsSpawned = 0;
    let fireworkStart = 0;
    let snowflakes: Flake[] = [];
    const particles: Particle[] = [];

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const makeFlake = (randomY: boolean): Flake => ({
      x: Math.random() * width,
      y: randomY ? Math.random() * height : -10,
      r: 1 + Math.random() * 2.2,
      speed: 0.5 + Math.random() * 1.3,
      drift: (Math.random() - 0.5) * 0.6,
      sway: Math.random() * Math.PI * 2,
      swaySpeed: 0.008 + Math.random() * 0.012,
      alpha: 0.35 + Math.random() * 0.55,
    });

    if (effect === 'snow') {
      const count = Math.max(30, Math.round((width * height) / 14000));
      snowflakes = Array.from({ length: count }, () => makeFlake(true));
    } else {
      fireworkStart = performance.now();
    }

    const spawnBurst = (x: number, y: number) => {
      const color =
        FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
      const count = 56 + Math.floor(Math.random() * 28);
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.15;
        const speed = 1.6 + Math.random() * 4.2;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1,
          decay: 0.008 + Math.random() * 0.008,
          color,
          size: 1.2 + Math.random() * 1.8,
        });
      }
    };

    const drawSnow = (dt: number) => {
      ctx.clearRect(0, 0, width, height);
      const flakeRgb =
        document.documentElement.getAttribute('data-theme') === 'light'
          ? '71, 85, 105'
          : '255, 255, 255';
      for (const f of snowflakes) {
        f.y += f.speed * dt * 0.06;
        f.sway += f.swaySpeed * dt * 0.06;
        f.x += (f.drift + Math.sin(f.sway) * 0.35) * dt * 0.06;
        if (f.y > height + 8) Object.assign(f, makeFlake(false));
        if (f.x < -10) f.x = width + 10;
        if (f.x > width + 10) f.x = -10;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${flakeRgb},${f.alpha})`;
        ctx.fill();
      }
    };

    const drawFireworks = (dt: number, now: number) => {
      ctx.clearRect(0, 0, width, height);
      const elapsed = now - fireworkStart;
      while (
        burstsSpawned < FIREWORK_SCHEDULE.length &&
        elapsed >= FIREWORK_SCHEDULE[burstsSpawned]
      ) {
        const x = width * (0.18 + Math.random() * 0.64);
        const y = height * (0.16 + Math.random() * 0.32);
        spawnBurst(x, y);
        burstsSpawned += 1;
      }

      ctx.globalCompositeOperation = 'lighter';
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.035 * dt * 0.06;
        p.x += p.vx * dt * 0.06;
        p.y += p.vy * dt * 0.06;
        p.life -= p.decay * dt * 0.06;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + p.life * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';

      if (elapsed > 3400 && particles.length === 0) {
        stopped = true;
        setFinished(true);
      }
    };

    const frame = (now: number) => {
      if (stopped) return;
      const dt = Math.min(50, now - lastFrame);
      lastFrame = now;
      if (effect === 'snow') drawSnow(dt);
      else drawFireworks(dt, now);
      if (!stopped) raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, width, height);
    };
  }, [effect]);

  if (!effect) return null;
  return (
    <canvas
      ref={canvasRef}
      className="seasonal-fx"
      data-effect={effect}
      aria-hidden="true"
    />
  );
}
