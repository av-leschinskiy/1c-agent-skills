import { z } from 'zod/v4';

import type { ServiceClient, ServiceOutcome } from './service.js';

export type ToolResult = {
  content: [{ type: 'text'; text: string }];
  isError?: true;
};

export const findTypesSchema = z.strictObject({
  q: z.string(),
  limit: z.number().int().optional(),
});

export const describeTypeSchema = z.strictObject({
  name: z.string(),
});

export const findObjectsSchema = z.strictObject({
  type: z.string(),
  q: z.string(),
  limit: z.number().int().optional(),
});

export const readObjectSchema = z.strictObject({
  type: z.string(),
  id: z.string(),
});

export const createObjectSchema = z.strictObject({
  type: z.string(),
  header: z.record(z.string(), z.unknown()),
  tables: z.record(z.string(), z.unknown()),
});

function toolResult(outcome: ServiceOutcome): ToolResult {
  const result: ToolResult = {
    content: [{ type: 'text', text: outcome.text }],
  };
  if (!outcome.ok) {
    result.isError = true;
  }
  return result;
}

export async function findTypes(
  args: { q: string; limit?: number },
  service: ServiceClient,
): Promise<ToolResult> {
  return toolResult(await service.get('/types', {
    q: args.q,
    limit: args.limit,
  }));
}

export async function describeType(
  args: { name: string },
  service: ServiceClient,
): Promise<ToolResult> {
  return toolResult(await service.get('/type', { name: args.name }));
}

export async function findObjects(
  args: { type: string; q: string; limit?: number },
  service: ServiceClient,
): Promise<ToolResult> {
  return toolResult(await service.get('/search', {
    type: args.type,
    q: args.q,
    limit: args.limit,
  }));
}

export async function readObject(
  args: { type: string; id: string },
  service: ServiceClient,
): Promise<ToolResult> {
  return toolResult(await service.get('/object', {
    type: args.type,
    id: args.id,
  }));
}

export async function createObject(
  args: {
    type: string;
    header: Record<string, unknown>;
    tables: Record<string, unknown>;
  },
  service: ServiceClient,
): Promise<ToolResult> {
  return toolResult(await service.post('/object', {
    type: args.type,
    header: args.header,
    tables: args.tables,
  }));
}

const readOnlyAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

export const toolCatalog = [
  {
    name: 'find_types',
    title: 'Find types',
    description: 'Finds catalogs and documents whose technical name or synonym contains the search string. Use this when the exact type name is unknown. This tool does not modify the database. The service returns a JSON response containing items and hasMore. If hasMore is true, there are more matches than items contains. There is no next page. Refine the search string or increase limit. Do not open descriptionUrl. To retrieve the type schema, call describe_type with the exact name.',
    annotations: readOnlyAnnotations,
    schema: findTypesSchema,
    call: findTypes,
  },
  {
    name: 'describe_type',
    title: 'Describe type',
    description: 'Returns the type schema, including fields, their value types, whether they are required, supported operations, exchange, and rules. Once you know the full type name, use this tool before looking up references or creating an object. This tool does not modify the database. The service returns a JSON response. Do not open searchUrl or objectUrl. To look up a reference, call find_objects with the type specified by targetType. To read an object, call read_object with type and id. Use values[].name for enumeration values. Build the creation request body using exchange and rules from this response.',
    annotations: readOnlyAnnotations,
    schema: describeTypeSchema,
    call: describeType,
  },
  {
    name: 'find_objects',
    title: 'Find objects',
    description: 'Finds objects to reference by searching for catalog items by part of their name or documents by number. Use this tool to obtain an id. It does not modify the database or return the full contents of an object. The service returns a JSON response containing items and hasMore. If hasMore is true, there are more matches than items contains. There is no next page. Refine the search string or increase limit. Use the id of the matching item to reference or read the object.',
    annotations: readOnlyAnnotations,
    schema: findObjectsSchema,
    call: findObjects,
  },
  {
    name: 'read_object',
    title: 'Read object',
    description: 'Reads a saved object using its known type and UUID. This tool does not modify the database. The service returns a JSON response containing the header and tables of the saved object in the header and tables fields.',
    annotations: readOnlyAnnotations,
    schema: readObjectSchema,
    call: readObject,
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
    schema: createObjectSchema,
    call: createObject,
  },
] as const;
