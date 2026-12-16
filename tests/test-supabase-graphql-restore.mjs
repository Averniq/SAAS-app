import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { addGraphqlRestoreDependency } from '../scripts/restore-supabase-15-graphql.mjs';

const extension = 'CREATE EXTENSION IF NOT EXISTS pg_graphql WITH SCHEMA graphql;\n';
const grant = 'GRANT ALL ON FUNCTION graphql_public.graphql("operationName" text, query text, variables jsonb, extensions jsonb) TO postgres;';
const archive = `-- Dumped from database version 15.8\n${extension}SET check_function_bodies = false;\n${grant}\nSELECT pg_catalog.setval('public.items_id_seq', 3);\n`;
const acl = '{supabase_admin=UC/supabase_admin,postgres=U*/supabase_admin,anon=U/supabase_admin,authenticated=U/supabase_admin,service_role=U/supabase_admin}';
const source = sql => ({sqlSha256: createHash('sha256').update(sql).digest('hex'), schemaAcls: {graphql: acl, graphql_public: acl}});

test('inserts the extension member before the first ACL and preserves all archive SQL', () => {
  const result = addGraphqlRestoreDependency(archive, source(archive));
  const start = result.indexOf('DO $aveniq_restore$');
  const end = result.indexOf(grant);
  assert.ok(start > result.indexOf(extension) && end > start);
  assert.match(result.slice(start, end), /ALTER EXTENSION pg_graphql ADD FUNCTION graphql_public\.graphql/);
  assert.equal(result.slice(0, start) + result.slice(end), archive);
});

test('rejects unsupported archives and repeated application', () => {
  for (const input of [archive.replace('15.8', '17.0'), archive.replace(extension, ''),
    archive.replace(grant, ''), archive + grant, addGraphqlRestoreDependency(archive, source(archive))]) {
    assert.throws(() => addGraphqlRestoreDependency(input, source(input)));
  }
});

test('rejects missing, corrupted or weaker source privilege evidence', () => {
  assert.throws(() => addGraphqlRestoreDependency(archive));
  assert.throws(() => addGraphqlRestoreDependency(archive + '\n', source(archive)));
  const changed = source(archive);
  changed.schemaAcls.graphql_public = acl.replace('anon=U/supabase_admin,', '');
  assert.throws(() => addGraphqlRestoreDependency(archive, changed));
});
