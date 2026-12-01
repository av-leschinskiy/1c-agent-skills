import assert from 'node:assert/strict';
import test from 'node:test';

import type { ServiceClient, ServiceOutcome } from './service.js';
import {
  createObject,
  createObjectSchema,
  findTypes,
  findTypesSchema,
  toolCatalog,
} from './tools.js';

const expectedTools = [
  {
    name: 'find_types',
    title: 'Find types',
    description: 'Finds catalogs and documents whose technical name or synonym contains the search string. Use this when the exact type name is unknown. This tool does not modify the database. The service returns a JSON response containing items and hasMore. If hasMore is true, there are more matches than items contains. There is no next page. Refine the search string or increase limit. Do not open descriptionUrl. To retrieve the type schema, call describe_type with the exact name.',
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'describe_type',
    title: 'Describe type',
    description: 'Returns the type schema, including fields, their value types, whether they are required, supported operations, exchange, and rules. Once you know the full type name, use this tool before looking up references or creating an object. This tool does not modify the database. The service returns a JSON response. Do not open searchUrl or objectUrl. To look up a reference, call find_objects with the type specified by targetType. To read an object, call read_object with type and id. Use values[].name for enumeration values. Build the creation request body using exchange and rules from this response.',
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'find_objects',
    title: 'Find objects',
    description: 'Finds objects to reference by searching for catalog items by part of their name or documents by number. Use this tool to obtain an id. It does not modify the database or return the full contents of an object. The service returns a JSON response containing items and hasMore. If hasMore is true, there are more matches than items contains. There is no next page. Refine the search string or increase limit. Use the id of the matching item to reference or read the object.',
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'read_object',
    title: 'Read object',
    description: 'Reads a saved object using its known type and UUID. This tool does not modify the database. The service returns a JSON response containing the header and tables of the saved object in the header and tables fields.',
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'create_object',
    title: 'Create object',
    description: 'Creates a catalog item or an unposted document. Use this tool when the user asks to create an object and you have gathered the values using the schema and search results. This tool modifies the database. Obtain confirmation from the user before calling it. The document is saved unposted. 1C assigns the document number. On success, number contains the document number and posted is false. Pass references as UUIDs from find_objects, not as names. The server does not fill in fields or calculate totals. Repeating the call creates another object without checking for one already created. If the request is rejected, use the rejection message to correct the request and call the tool again, or pass the message to the manager. The service returns a JSON response.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
];

function serviceWith(outcome: ServiceOutcome): {
  service: ServiceClient;
  getCalls: Array<{ path: string; query: Record<string, string | number | undefined> }>;
  postCalls: Array<{ path: string; body: unknown }>;
} {
  const getCalls: Array<{ path: string; query: Record<string, string | number | undefined> }> = [];
  const postCalls: Array<{ path: string; body: unknown }> = [];
  return {
    getCalls,
    postCalls,
    service: {
      async get(path, query) {
        getCalls.push({ path, query });
        return outcome;
      },
      async post(path, body) {
        postCalls.push({ path, body });
        return outcome;
      },
    },
  };
}

test('the catalog contains five tools in the specified order with exactly the expected metadata', () => {
  assert.deepEqual(
    toolCatalog.map(({ name, title, description, annotations }) => ({
      name,
      title,
      description,
      annotations,
    })),
    expectedTools,
  );
});

test('schemas strictly validate top-level fields and allow arbitrary object contents', () => {
  assert.equal(findTypesSchema.safeParse({ q: 'a', extra: 1 }).success, false);

  const value = {
    type: 't',
    header: { Поле: null, Число: 1 },
    tables: { Строки: [{ Ссылка: 'uuid' }] },
  };
  assert.equal(createObjectSchema.safeParse(value).success, true);
  assert.equal(createObjectSchema.safeParse({ ...value, posted: false }).success, false);
  assert.equal(createObjectSchema.safeParse({ ...value, header: [] }).success, false);
});

test('type search passes undefined for an omitted limit and preserves the successful response text', async () => {
  const text = '{"items":[],"hasMore":true}';
  const fake = serviceWith({ ok: true, text });

  const result = await findTypes({ q: 'a' }, fake.service);

  assert.deepEqual(fake.getCalls, [
    { path: '/types', query: { q: 'a', limit: undefined } },
  ]);
  assert.deepEqual(result, { content: [{ type: 'text', text }] });
});

test('a service failure produces a tool error with the same text', async () => {
  const fake = serviceWith({ ok: false, text: 'Request rejected' });

  const result = await findTypes({ q: 'a', limit: 0 }, fake.service);

  assert.deepEqual(result, {
    content: [{ type: 'text', text: 'Request rejected' }],
    isError: true,
  });
});

test('object creation sends the header and tables unchanged in a single request', async () => {
  const fake = serviceWith({ ok: true, text: '{"id":"uuid"}' });
  const header = { Поле: null, Число: 1 };
  const tables = { Строки: [{ Ссылка: 'uuid' }] };

  await createObject({ type: 't', header, tables }, fake.service);

  assert.deepEqual(fake.postCalls, [
    { path: '/object', body: { type: 't', header, tables } },
  ]);
});
