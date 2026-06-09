import type { Config } from 'drizzle-kit';

export default {
  schema: './src/models/schema.ts',
  out: './migrations',
  dialect: 'sqlite',
  dbCredentials: {
    url: './db/arcane.db',
  },
} satisfies Config;