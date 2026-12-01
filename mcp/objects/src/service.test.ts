import assert from 'node:assert/strict';
import test from 'node:test';

import type { PublicationSource } from './publication.js';
import {
  createServiceClient,
  DEFAULT_TIMEOUT_MS,
  UNAVAILABLE_TEXT,
} from './service.js';

const publication: PublicationSource = {
  async get() {
    return {
      ok: true,
      publication: {
        url: 'http://127.0.0.1:9/pub',
        user: 'Администратор',
        password: '',
      },
    };
  },
};

function response(text: string, status: number): Response {
  return new Response(text, { status });
}

test('a successful HTTP 201 response returns the original body', async () => {
  const body = ' {"number":"0001","posted":false}\n';
  const client = createServiceClient({
    publication,
    fetch: async () => response(body, 201),
  });

  const outcome = await client.post('/object', { type: 'Документ.Счёт' });

  assert.deepEqual(outcome, { ok: true, text: body });
});

test('an error in an HTTP 200 response body is reported as a rejection', async () => {
  const body = JSON.stringify({
    error: {
      message: 'The object failed required field validation',
      code: 'validation_failed',
      details: [
        { path: 'header.Партнер', message: 'The field is empty' },
        { path: null, message: 'Empty rejection' },
      ],
    },
  });
  const client = createServiceClient({
    publication,
    fetch: async () => response(body, 200),
  });

  const outcome = await client.get('/object', { type: 'Документ.Счёт', id: 'x' });

  assert.equal(outcome.ok, false);
  assert.equal(outcome.text, 'The object failed required field validation\nvalidation_failed\nheader.Партнер: The field is empty\nnull: Empty rejection');
  assert.equal(outcome.text.includes(UNAVAILABLE_TEXT), false);
});

test('an HTTP 422 response with a JSON error is reported as a rejection', async () => {
  const body = JSON.stringify({
    error: {
      code: 'validation_failed',
      message: 'The object failed required field validation',
      details: [{ path: 'header.Партнер', message: 'The field is empty' }],
    },
  });
  const client = createServiceClient({
    publication,
    fetch: async () => response(body, 422),
  });

  const outcome = await client.post('/object', { type: 'Документ.Счёт' });

  assert.equal(outcome.ok, false);
  assert.equal(
    outcome.text,
    'The object failed required field validation\nvalidation_failed\nheader.Партнер: The field is empty',
  );
  assert.equal(outcome.text.includes('The object service is unavailable. This does not indicate that the write was rejected.'), false);
});

test('the client neither exposes the URL nor retries the request when the connection drops', async () => {
  let calls = 0;
  const client = createServiceClient({
    publication,
    fetch: async () => {
      calls += 1;
      throw new Error('http://127.0.0.1:9/pub');
    },
  });

  const outcome = await client.get('/types', { q: 'счет' });

  assert.deepEqual(outcome, { ok: false, text: UNAVAILABLE_TEXT });
  assert.equal(calls, 1);
});

test('the client does not follow redirects', async () => {
  let calls = 0;
  let init: RequestInit | undefined;
  const client = createServiceClient({
    publication,
    fetch: async (_input, requestInit) => {
      calls += 1;
      init = requestInit;
      return response('', 302);
    },
  });

  const outcome = await client.get('/types', {});

  assert.equal(init?.redirect, 'manual');
  assert.equal(calls, 1);
  assert.deepEqual(outcome, { ok: false, text: UNAVAILABLE_TEXT });
});

test('the timeout aborts the request after a single fetch call', async () => {
  let calls = 0;
  const client = createServiceClient({
    publication,
    timeoutMs: 30,
    fetch: async (_input, init) => {
      calls += 1;
      await new Promise<void>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
      });
      throw new Error('unreachable');
    },
  });

  const outcome = await client.get('/types', {});

  assert.deepEqual(outcome, { ok: false, text: UNAVAILABLE_TEXT });
  assert.equal(calls, 1);
  assert.equal(DEFAULT_TIMEOUT_MS, 60000);
});

test('GET preserves the encoded path, encodes query parameters, and returns the successful response body unchanged', async () => {
  let actualUrl = '';
  let actualInit: RequestInit | undefined;
  const body = '{"items":[],"hasMore":true}';
  const client = createServiceClient({
    publication,
    fetch: async (input, init) => {
      actualUrl = String(input);
      actualInit = init;
      return response(body, 200);
    },
  });

  const outcome = await client.get(
    `/type?name=${encodeURIComponent('Документ._ДемоСчетНаОплатуПокупателю')}`,
    { q: 'счёт а', omitted: undefined, limit: 0, empty: '' },
  );

  assert.deepEqual(outcome, { ok: true, text: body });
  assert.equal(actualUrl, 'http://127.0.0.1:9/pub/hs/objects/type?name=%D0%94%D0%BE%D0%BA%D1%83%D0%BC%D0%B5%D0%BD%D1%82._%D0%94%D0%B5%D0%BC%D0%BE%D0%A1%D1%87%D0%B5%D1%82%D0%9D%D0%B0%D0%9E%D0%BF%D0%BB%D0%B0%D1%82%D1%83%D0%9F%D0%BE%D0%BA%D1%83%D0%BF%D0%B0%D1%82%D0%B5%D0%BB%D1%8E&q=%D1%81%D1%87%D1%91%D1%82%20%D0%B0&limit=0&empty=');
  assert.equal(actualUrl.includes('+'), false);
  assert.equal(actualUrl.includes('secret-ib'), false);
  assert.equal(actualInit?.method, 'GET');
  assert.ok(actualInit?.signal instanceof AbortSignal);
  const headers = new Headers(actualInit?.headers);
  assert.equal(headers.get('Authorization'), `Basic ${Buffer.from('Администратор:', 'utf8').toString('base64')}`);
  assert.equal(JSON.stringify(outcome).includes(headers.get('Authorization') ?? ''), false);
  assert.equal(JSON.stringify(outcome).includes('Администратор'), false);
  assert.equal(JSON.stringify(outcome).includes('secret-ib'), false);
});

test('GET includes an empty q parameter and omits limit when it is undefined', async () => {
  let actualUrl = '';
  const client = createServiceClient({
    publication,
    fetch: async (input) => {
      actualUrl = String(input);
      return response('{}', 200);
    },
  });

  await client.get('/types', { q: '', limit: undefined });

  assert.equal(actualUrl, 'http://127.0.0.1:9/pub/hs/objects/types?q=');
});

test('POST sends JSON with the correct Content-Type header in a single fetch call', async () => {
  let calls = 0;
  let actualInit: RequestInit | undefined;
  const argument = { value: null, count: 2, items: ['один', 3] };
  const client = createServiceClient({
    publication,
    fetch: async (_input, init) => {
      calls += 1;
      actualInit = init;
      return response('{}', 200);
    },
  });

  await client.post('/object', argument);

  assert.equal(calls, 1);
  assert.equal(actualInit?.method, 'POST');
  const headers = new Headers(actualInit?.headers);
  assert.equal(headers.get('Content-Type'), 'application/json; charset=utf-8');
  assert.equal(actualInit?.body, JSON.stringify(argument));
});

test('an HTTP 401 response with a non-JSON body is reported as service unavailability', async () => {
  const client = createServiceClient({
    publication,
    fetch: async () => response('not json', 401),
  });

  const outcome = await client.get('/object', {});

  assert.deepEqual(outcome, { ok: false, text: UNAVAILABLE_TEXT });
  assert.equal(outcome.text.includes('validation_failed'), false);
});

test('a response body read error does not expose the publication URL', async () => {
  const brokenResponse = response('{}', 200);
  brokenResponse.text = async () => {
    throw new Error('http://127.0.0.1:9/pub/hs/objects/types');
  };
  const client = createServiceClient({
    publication,
    fetch: async () => brokenResponse,
  });

  const outcome = await client.get('/types', {});

  assert.deepEqual(outcome, { ok: false, text: UNAVAILABLE_TEXT });
  assert.equal(outcome.text.includes('http://127.0.0.1:9/pub'), false);
});

test('the client skips fetch when publication lookup fails', async () => {
  let calls = 0;
  const unavailablePublication: PublicationSource = {
    async get() {
      return { ok: false };
    },
  };
  const client = createServiceClient({
    publication: unavailablePublication,
    fetch: async () => {
      calls += 1;
      return response('{}', 200);
    },
  });

  const outcome = await client.get('/types', {});

  assert.deepEqual(outcome, { ok: false, text: UNAVAILABLE_TEXT });
  assert.equal(calls, 0);
});
