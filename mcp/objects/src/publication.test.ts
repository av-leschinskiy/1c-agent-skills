import assert from 'node:assert/strict';
import test from 'node:test';

import { createEnvPublicationSource } from './publication.js';

test('reads the publication settings from the environment and removes the trailing slash', async () => {
  const source = createEnvPublicationSource({
    ONEC_HTTP_URL: 'http://localhost/base/',
    ONEC_USER: 'Администратор',
    ONEC_PASSWORD: 'secret',
  });
  assert.deepEqual(await source.get(), {
    ok: true,
    publication: { url: 'http://localhost/base', user: 'Администратор', password: 'secret' },
  });
});

test('the password is optional', async () => {
  const source = createEnvPublicationSource({
    ONEC_HTTP_URL: 'http://localhost/base',
    ONEC_USER: 'Администратор',
  });
  assert.deepEqual(await source.get(), {
    ok: true,
    publication: { url: 'http://localhost/base', user: 'Администратор', password: '' },
  });
});

test('returns no publication if the URL is missing or invalid or the username is missing', async () => {
  for (const env of [
    {},
    { ONEC_USER: 'Администратор' },
    { ONEC_HTTP_URL: 'http://localhost/base' },
    { ONEC_HTTP_URL: 'localhost/base', ONEC_USER: 'Администратор' },
  ]) {
    assert.deepEqual(await createEnvPublicationSource(env).get(), { ok: false });
  }
});
