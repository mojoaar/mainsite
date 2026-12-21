import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FormField } from './FormField';

describe('FormField', () => {
  it('links hint and error ids to the child input', () => {
    const html = renderToStaticMarkup(
      <FormField
        id="site-name"
        label="Site name"
        hint="Shown in the header."
        error="This field is required."
      >
        <input id="site-name" name="siteName" className="admin-input" />
      </FormField>,
    );
    const input = html.match(/<input[^>]*>/)?.[0];
    expect(input).toContain('aria-invalid="true"');
    expect(input).toContain(
      'aria-describedby="site-name-hint site-name-error"',
    );
    expect(html).toContain('<p class="admin-hint" id="site-name-hint">');
    expect(html).toContain(
      '<p class="admin-field-error" id="site-name-error" role="alert">',
    );
  });

  it('keeps an existing aria-describedby and omits aria-invalid without an error', () => {
    const html = renderToStaticMarkup(
      <FormField id="site-name" label="Site name" hint="Optional.">
        <input
          id="site-name"
          name="siteName"
          aria-describedby="existing-hint"
          className="admin-input"
        />
      </FormField>,
    );
    const input = html.match(/<input[^>]*>/)?.[0];
    expect(input).not.toContain('aria-invalid');
    expect(input).toContain('aria-describedby="existing-hint site-name-hint"');
  });

  it('falls back when children are not a single element', () => {
    const html = renderToStaticMarkup(
      <FormField id="site-group" label="Group" hint="Hint." error="Error.">
        <>
          <input id="first" />
          <input id="second" />
        </>
      </FormField>,
    );
    expect(html).toContain('id="site-group-hint"');
    expect(html).toContain('id="site-group-error"');
    expect(html).toContain('id="first"');
    expect(html).toContain('id="second"');
  });
});
