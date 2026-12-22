import { describe, expect, it, vi } from 'vitest';
import { AppError } from './errors';
import { readFormData, readJson, route } from './http';

const encoder = new TextEncoder();

function jsonRequest(body: string, headers: Record<string, string> = {}) {
  return new Request('http://localhost/api/v1/profile', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...headers },
    body,
  });
}

describe('readJson', () => {
  it('rejects a body over 64 KiB with payload_too_large 413', async () => {
    const body = JSON.stringify({ data: 'a'.repeat(64 * 1024) });
    let caught: unknown;
    try {
      await readJson(jsonRequest(body));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AppError);
    const appError = caught as AppError;
    expect(appError.code).toBe('payload_too_large');
    expect(appError.status).toBe(413);
    expect(appError.message).toBe('Request body is too large');
  });

  it('rejects a declared Content-Length over the limit', async () => {
    let caught: unknown;
    try {
      await readJson(
        jsonRequest('{}', { 'Content-Length': String(64 * 1024 + 1) }),
      );
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AppError);
    const appError = caught as AppError;
    expect(appError.code).toBe('payload_too_large');
    expect(appError.status).toBe(413);
  });

  it('counts UTF-8 bytes rather than characters', async () => {
    const value = 'é'.repeat(33 * 1024);
    const body = JSON.stringify({ value });
    expect(encoder.encode(body).length).toBeGreaterThan(64 * 1024);
    await expect(readJson(jsonRequest(body))).rejects.toMatchObject({
      code: 'payload_too_large',
      status: 413,
    });
  });

  it('keeps malformed JSON as validation_error 422', async () => {
    await expect(readJson(jsonRequest('{bad json'))).rejects.toMatchObject({
      code: 'validation_error',
      status: 422,
      message: 'Invalid JSON body',
    });
  });

  it('maps payload_too_large to a 413 JSON response through route', async () => {
    const body = JSON.stringify({ data: 'a'.repeat(64 * 1024) });
    const response = await route(jsonRequest(body), async () => {
      await readJson(jsonRequest(body));
      return new Response('unexpected');
    });
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({
      error: {
        code: 'payload_too_large',
        message: 'Request body is too large',
      },
    });
  });

  it('accepts JSON at the byte limit', async () => {
    const wrapperBytes = encoder.encode('{"data":""}').length;
    const body = `{"data":"${'a'.repeat(64 * 1024 - wrapperBytes)}"}`;
    expect(encoder.encode(body).length).toBe(64 * 1024);
    await expect(readJson(jsonRequest(body))).resolves.toEqual({
      data: 'a'.repeat(64 * 1024 - wrapperBytes),
    });
  });

  it('stops reading at the first excess chunk without draining the rest', async () => {
    let pulls = 0;
    const cancel = vi.fn(() => Promise.resolve());
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls === 1) {
          controller.enqueue(new Uint8Array(64 * 1024 + 1));
        } else {
          // A second read would await this forever, so this test only
          // completes if the reader cancels after the excess chunk instead of
          // draining the rest of the stream.
          return new Promise<never>(() => {});
        }
      },
      cancel,
    });
    const request = new Request('http://localhost/api/v1/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: stream,
      // undici requires `duplex` for a ReadableStream body; the DOM RequestInit
      // type does not declare it.
      duplex: 'half',
    } as RequestInit);
    await expect(readJson(request)).rejects.toMatchObject({
      code: 'payload_too_large',
      status: 413,
    });
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});

describe('readFormData', () => {
  it('parses a valid multipart/form-data request within maxBytes', async () => {
    const form = new FormData();
    form.set('altEn', 'Hello');
    form.set(
      'file',
      new File([new Uint8Array([1, 2, 3])], 'test.png', {
        type: 'image/png',
      }),
    );
    const request = new Request('http://localhost/api/v1/assets', {
      method: 'POST',
      body: form,
    });
    const parsed = await readFormData(request, 1024 * 1024);
    expect(parsed.get('altEn')).toBe('Hello');
    const file = parsed.get('file');
    expect(file).toBeInstanceOf(File);
    expect((file as File).size).toBe(3);
  });

  it('rejects non-multipart requests with validation_error 422', async () => {
    const request = new Request('http://localhost/api/v1/assets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    await expect(readFormData(request, 1024)).rejects.toMatchObject({
      code: 'validation_error',
      status: 422,
      message: 'Invalid form body',
    });
  });

  it('rejects malformed multipart bodies with validation_error 422', async () => {
    const request = new Request('http://localhost/api/v1/assets', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/form-data; boundary=abc' },
      body: 'not-valid-multipart',
    });
    await expect(readFormData(request, 1024)).rejects.toMatchObject({
      code: 'validation_error',
      status: 422,
      message: 'Invalid form body',
    });
  });

  it('rejects declared Content-Length over maxBytes with 413', async () => {
    const request = new Request('http://localhost/api/v1/assets', {
      method: 'POST',
      headers: {
        'Content-Type': 'multipart/form-data; boundary=abc',
        'Content-Length': '2048',
      },
      body: 'small',
    });
    await expect(readFormData(request, 1024)).rejects.toMatchObject({
      code: 'payload_too_large',
      status: 413,
      message: 'Request body is too large',
    });
  });

  it('cancels chunked stream when body exceeds maxBytes with 413', async () => {
    let pulls = 0;
    const cancel = vi.fn(() => Promise.resolve());
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls === 1) {
          controller.enqueue(new Uint8Array(1025));
        } else {
          return new Promise<never>(() => {});
        }
      },
      cancel,
    });
    const request = new Request('http://localhost/api/v1/assets', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/form-data; boundary=abc' },
      body: stream,
      duplex: 'half',
    } as RequestInit);
    await expect(readFormData(request, 1024)).rejects.toMatchObject({
      code: 'payload_too_large',
      status: 413,
    });
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
