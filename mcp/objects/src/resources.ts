import type { ServiceClient } from './service.js';

export const OBJECT_TYPES_URI = 'objects://types';

const objectTypesDescription = 'Lists the catalog and document types available through the object service. The application includes this text in the context so type names are available without calling find_types. Reading this resource does not modify the database. The JSON response from the service contains items and hasMore. When hasMore is true, additional types exist beyond those listed in items. There is no next page. Do not open descriptionUrl. To retrieve a type schema, call describe_type with the exact name. When hasMore is true, this resource cannot provide the full list. Use find_types to search for a type by name.';

export type ResourceReadResult = {
  contents: [{
    uri: string;
    mimeType: 'application/json';
    text: string;
  }];
};

export async function readObjectTypes(
  uri: URL,
  service: ServiceClient,
): Promise<ResourceReadResult> {
  // The service requires a nonempty search string and returns at most 100 types.
  // The full name of every catalog and document type contains a period.
  const outcome = await service.get('/types', { q: '.', limit: 100 });
  if (!outcome.ok) {
    throw new Error(outcome.text);
  }
  return {
    contents: [{
      uri: uri.href,
      mimeType: 'application/json',
      text: outcome.text,
    }],
  };
}

export const resourceCatalog = [
  {
    name: 'Типы объектов 1С',
    title: '1C Object Types',
    uri: OBJECT_TYPES_URI,
    description: objectTypesDescription,
    mimeType: 'application/json' as const,
    read: readObjectTypes,
  },
] as const;
