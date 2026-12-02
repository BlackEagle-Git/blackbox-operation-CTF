import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';
import { getSupabaseConnectionUrl, parsePostgresConnectionUrl } from './connectionString.ts';

dotenv.config();

const connectionUrl = getSupabaseConnectionUrl(process.env);
if (!connectionUrl) {
  throw new Error('SUPABASE_DB_URL or DATABASE_URL must be set in environment variables.');
}

const cfg = parsePostgresConnectionUrl(connectionUrl);

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    ssl: cfg.ssl === false ? false : 'require',
  },
  verbose: true,
});
