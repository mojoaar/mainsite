import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import UmamiScript from './UmamiScript';

const UMAMI_KEYS = ['UMAMI_SCRIPT_URL', 'UMAMI_WEBSITE_ID'] as const;

type UmamiKey = (typeof UMAMI_KEYS)[number];

let savedEnv: Partial<Record<UmamiKey, string | undefined>> = {};

beforeEach(() => {
  savedEnv = {};
  for (const key of UMAMI_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of UMAMI_KEYS) {
    const value = savedEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  savedEnv = {};
});

describe('UmamiScript', () => {
  it('renders nothing when script settings are absent', () => {
    const html = renderToStaticMarkup(createElement(UmamiScript));
    expect(html).toBe('');
  });

  it('configures the Next Script element with website id when env is set', () => {
    process.env.UMAMI_SCRIPT_URL = 'https://analytics.example.test/script.js';
    process.env.UMAMI_WEBSITE_ID = 'site-123';
    const element = UmamiScript();
    expect(element).not.toBeNull();
    expect(element?.props).toMatchObject({
      src: 'https://analytics.example.test/script.js',
      'data-website-id': 'site-123',
      strategy: 'afterInteractive',
    });
  });
});
