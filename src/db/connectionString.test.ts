import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getSupabaseConnectionUrl,
  normalizePostgresUrlCandidate,
  parsePostgresConnectionUrl,
} from './connectionString.ts';

test('parsePostgresConnectionUrl parses standard and bracketed Supabase URLs with special characters', () => {
  const synthetic = 'postgresql://postgres:[p@ss/w*rd#1]@db.example.supabase.co:5432/postgres';
  const parsed = parsePostgresConnectionUrl(synthetic);
  assert.equal(parsed.host, 'db.example.supabase.co');
  assert.equal(parsed.port, 5432);
  assert.equal(parsed.user, 'postgres');
  assert.equal(parsed.password, 'p@ss/w*rd#1');
  assert.equal(parsed.database, 'postgres');
  assert.deepEqual(parsed.ssl, { rejectUnauthorized: false });

  const localUrl = 'postgres://postgres:devpass@localhost:5432/mydb';
  const parsedLocal = parsePostgresConnectionUrl(localUrl);
  assert.equal(parsedLocal.host, 'localhost');
  assert.equal(parsedLocal.password, 'devpass');
  assert.equal(parsedLocal.database, 'mydb');
  assert.equal(parsedLocal.ssl, false);
});

test('getSupabaseConnectionUrl prefers SUPABASE_DB_URL then DATABASE_URL and safely ignores placeholders or invalid schemes', () => {
  assert.equal(getSupabaseConnectionUrl({}), undefined);
  assert.equal(getSupabaseConnectionUrl({ DATABASE_URL: '""' }), undefined);
  assert.equal(getSupabaseConnectionUrl({ DATABASE_URL: 'MY_DATABASE_URL' }), undefined);
  assert.equal(
    getSupabaseConnectionUrl({ SUPABASE_DB_URL: 'https://not-postgres.example.com' }),
    undefined
  );
  assert.equal(
    normalizePostgresUrlCandidate(`psql 'postgresql://u:p@db.host:5432/postgres'`),
    'postgresql://u:p@db.host:5432/postgres'
  );
  assert.equal(
    getSupabaseConnectionUrl({ DATABASE_URL: '"postgresql://u:p@db.host:5432/postgres"' }),
    'postgresql://u:p@db.host:5432/postgres'
  );
  assert.equal(
    getSupabaseConnectionUrl({
      SUPABASE_DB_URL: 'postgresql://u:p@supa.host:5432/postgres',
      DATABASE_URL: 'postgresql://u:p@other.host:5432/postgres',
    }),
    'postgresql://u:p@supa.host:5432/postgres'
  );
});
