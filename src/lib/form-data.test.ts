import { describe, expect, it } from 'vitest';
import { collectSubmittedValues, fieldString } from './form-data';

describe('fieldString', () => {
  it('returns string fields and empty string for missing values', () => {
    const data = new FormData();
    data.set('name', 'Sample');
    expect(fieldString(data, 'name')).toBe('Sample');
    expect(fieldString(data, 'missing')).toBe('');
  });
});

describe('collectSubmittedValues', () => {
  it('keeps normal fields and serializes repeated groups', () => {
    const data = new FormData();
    data.set('slug', 'sample');
    data.set('hidden', '');
    data.append('enabledSections', 'home');
    data.append('enabledSections', 'projects');
    data.append('enabledSections', '');
    data.append('socialPlatform', 'github');
    data.append('socialPlatform', '');
    data.append('socialUrl', 'https://example.test');
    data.append('socialUrl', '');

    expect(collectSubmittedValues(data)).toEqual({
      slug: 'sample',
      hidden: '',
      enabledSections: '["home","projects"]',
      socialPlatform: '["github",""]',
      socialUrl: '["https://example.test",""]',
    });
  });

  it('preserves an explicitly empty enabledSections marker', () => {
    const data = new FormData();
    data.append('enabledSections', '');
    expect(collectSubmittedValues(data)).toEqual({ enabledSections: '[]' });
  });
});
