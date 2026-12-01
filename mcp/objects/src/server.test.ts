import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import { Client, InMemoryTransport } from '@modelcontextprotocol/client';

import { createMcpServer } from './server.js';
import type { ServiceClient, ServiceOutcome } from './service.js';
import { toolCatalog } from './tools.js';

type Post = { path: string; body: unknown };

async function connectedClient(
  t: TestContext,
  service: ServiceClient,
): Promise<Client> {
  const server = createMcpServer(service);
  const client = new Client({ name: 'test', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  t.after(async () => {
    await Promise.allSettled([client.close(), server.close()]);
  });
  return client;
}

function serviceWith(
  getOutcome: ServiceOutcome,
  postOutcome: ServiceOutcome = { ok: true, text: '{"id":"uuid"}' },
): { service: ServiceClient; posts: Post[] } {
  const posts: Post[] = [];
  return {
    posts,
    service: {
      async get() {
        return getOutcome;
      },
      async post(path, body) {
        posts.push({ path, body });
        return postOutcome;
      },
    },
  };
}

test('the server registers only the tools in the catalog, preserving their metadata and order', async (t) => {
  const fake = serviceWith({ ok: true, text: '{}' });
  const client = await connectedClient(t, fake.service);

  const result = await client.listTools();

  assert.deepEqual(
    result.tools.map(({ name, title, description, annotations }) => ({
      name,
      title,
      description,
      annotations,
    })),
    toolCatalog.map(({ name, title, description, annotations }) => ({
      name,
      title,
      description,
      annotations,
    })),
  );
});

test('type search returns the service response text to the model on success', async (t) => {
  const text = '{"items":[],"hasMore":true}';
  const fake = serviceWith({ ok: true, text });
  const client = await connectedClient(t, fake.service);

  const result = await client.callTool({
    name: 'find_types',
    arguments: { q: 'счёт' },
  });

  assert.deepEqual(result.content, [{ type: 'text', text }]);
  assert.equal(Boolean(result.isError), false);
});

test('a service failure is returned as a tool error', async (t) => {
  const fake = serviceWith({ ok: false, text: 'Request rejected' });
  const client = await connectedClient(t, fake.service);

  const result = await client.callTool({
    name: 'find_types',
    arguments: { q: 'счёт' },
  });

  assert.deepEqual(result.content, [{ type: 'text', text: 'Request rejected' }]);
  assert.equal(result.isError, true);
});

test('object creation forwards null values and table rows', async (t) => {
  const fake = serviceWith({ ok: true, text: '{}' });
  const client = await connectedClient(t, fake.service);

  const args = {
    type: 't',
    header: { Поле: null, Число: 1 },
    tables: { Строки: [{ Ссылка: 'uuid', Количество: 1 }] },
  };

  const result = await client.callTool({
    name: 'create_object',
    arguments: args,
  });

  assert.equal(fake.posts.length, 1);
  assert.deepEqual(fake.posts[0], { path: '/object', body: args });
  assert.equal(Boolean(result.isError), false);
});

test('object creation rejects an unexpected argument without sending an HTTP request', async (t) => {
  const fake = serviceWith({ ok: true, text: '{}' });
  const client = await connectedClient(t, fake.service);

  const result = await client.callTool({
    name: 'create_object',
    arguments: {
      type: 't',
      header: {},
      tables: {},
      posted: true,
    },
  });

  assert.equal(result.isError, true);
  const content = result.content as Array<{ type: string; text: string }>;
  assert.ok(content[0].text.includes('posted'));
  assert.equal(fake.posts.length, 0);
});

const objectTypesDescription = 'Lists the catalog and document types available through the object service. The application includes this text in the context so type names are available without calling find_types. Reading this resource does not modify the database. The JSON response from the service contains items and hasMore. When hasMore is true, additional types exist beyond those listed in items. There is no next page. Do not open descriptionUrl. To retrieve a type schema, call describe_type with the exact name. When hasMore is true, this resource cannot provide the full list. Use find_types to search for a type by name.';

function recordingService(outcome: ServiceOutcome): {
  service: ServiceClient;
  gets: Array<{ path: string; query: Record<string, string | number | undefined> }>;
} {
  const gets: Array<{ path: string; query: Record<string, string | number | undefined> }> = [];
  return {
    gets,
    service: {
      async get(path, query) {
        gets.push({ path, query });
        return outcome;
      },
      async post() {
        return { ok: true, text: '{}' };
      },
    },
  };
}

test('the "Типы объектов 1С" resource returns the service type list for the model context', async (t) => {
  const text = '{"items":[{"name":"Документ.Счёт","title":"Счёт","kind":"document"}],"hasMore":true}';
  const fake = recordingService({ ok: true, text });
  const client = await connectedClient(t, fake.service);

  const listed = await client.listResources();

  assert.equal(fake.gets.length, 0);
  assert.deepEqual(listed.resources, [{
    uri: 'objects://types',
    name: 'Типы объектов 1С',
    title: '1C Object Types',
    description: objectTypesDescription,
    mimeType: 'application/json',
  }]);

  const read = await client.readResource({ uri: 'objects://types' });

  assert.deepEqual(fake.gets, [
    { path: '/types', query: { q: '.', limit: 100 } },
  ]);
  assert.deepEqual(read.contents, [{
    uri: 'objects://types',
    mimeType: 'application/json',
    text,
  }]);
});

test('reading the type list fails when the service returns an error', async (t) => {
  const text = 'The object service is unavailable. This error does not indicate that a write was rejected.';
  const fake = recordingService({ ok: false, text });
  const client = await connectedClient(t, fake.service);

  await assert.rejects(
    () => client.readResource({ uri: 'objects://types' }),
    { message: text },
  );
  assert.deepEqual(fake.gets, [
    { path: '/types', query: { q: '.', limit: 100 } },
  ]);
});
