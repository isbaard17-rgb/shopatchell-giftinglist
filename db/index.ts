import { getDatabase } from '@netlify/database';
import { drizzle } from 'drizzle-orm/netlify-db';
import * as schema from './schema.js';

let client: ReturnType<typeof createDatabase> | undefined;

function createDatabase() {
  return drizzle({ schema, client: getDatabase() });
}

export function database() {
  return client ??= createDatabase();
}
