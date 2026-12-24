import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const signature = 'graphql_public.graphql(text, text, jsonb, jsonb)';
const grant = 'GRANT ALL ON FUNCTION graphql_public.graphql("operationName" text, query text, variables jsonb, extensions jsonb) TO postgres;';
const schemaAcl = '{supabase_admin=UC/supabase_admin,postgres=U*/supabase_admin,anon=U/supabase_admin,authenticated=U/supabase_admin,service_role=U/supabase_admin}';

// The 15.8.1.085 bootstrap hook creates this function as an extension member.
// pg_dump retains its ACL and expects extension creation to supply the function.
const bootstrap = `DO $aveniq_restore$
BEGIN
  IF current_user <> 'supabase_admin'
      OR NOT EXISTS (
        SELECT FROM pg_catalog.pg_extension e
        JOIN pg_catalog.pg_proc p ON p.pronamespace = e.extnamespace
        JOIN pg_catalog.pg_depend d ON d.objid = p.oid AND d.refobjid = e.oid
        WHERE e.extname = 'pg_graphql' AND e.extversion = '1.5.11'
          AND e.extnamespace = pg_catalog.to_regnamespace('graphql')
          AND p.proname = 'resolve' AND p.pronargs = 4
          AND d.classid = 'pg_catalog.pg_proc'::regclass
          AND d.refclassid = 'pg_catalog.pg_extension'::regclass AND d.deptype = 'e'
      )
      OR pg_catalog.to_regprocedure('${signature}') IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected pg_graphql restore state';
  END IF;
END
$aveniq_restore$;
CREATE FUNCTION graphql_public.graphql(
  "operationName" text DEFAULT NULL::text,
  query text DEFAULT NULL::text,
  variables jsonb DEFAULT NULL::jsonb,
  extensions jsonb DEFAULT NULL::jsonb
) RETURNS jsonb LANGUAGE sql AS $function$
            select graphql.resolve(
                query := query,
                variables := coalesce(variables, '{}'),
                "operationName" := "operationName",
                extensions := extensions
            );
        $function$;
ALTER EXTENSION pg_graphql ADD FUNCTION ${signature};
GRANT USAGE ON SCHEMA graphql, graphql_public TO postgres WITH GRANT OPTION;
GRANT USAGE ON SCHEMA graphql, graphql_public TO anon, authenticated, service_role;

`;

export function addGraphqlRestoreDependency(sql, source) {
  // pg_dump compares changes against pg_init_privs. A template0 target has
  // neither vendor namespace baseline. Require the captured ACLs to match it.
  if (source?.sqlSha256 !== createHash('sha256').update(sql).digest('hex')
      || !['graphql', 'graphql_public'].every(name => source.schemaAcls?.[name] === schemaAcl)) {
    throw new Error('Expected matching archive SQL and verified source GraphQL schema privileges');
  }
  const extension = /^CREATE EXTENSION IF NOT EXISTS pg_graphql WITH SCHEMA graphql;$/gm;
  const definitions = /^CREATE (?:OR REPLACE )?FUNCTION graphql_public\.graphql\(/m;
  const acl = sql.indexOf(`\n${grant}`) + 1;
  const extensions = [...sql.matchAll(extension)];
  if (extensions.length !== 1 || acl === 0 || acl < extensions[0].index
      || sql.indexOf(grant, acl + grant.length) !== -1 || definitions.test(sql)) {
    throw new Error('Archive does not match the known Supabase GraphQL dependency order');
  }
  if (!/^-- Dumped from database version 15\.8(?:\s|$)/m.test(sql)) {
    throw new Error('Expected an archive from the qualified PostgreSQL 15.8 image');
  }
  return sql.slice(0, acl) + bootstrap + sql.slice(acl);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Use only with trusted pg_restore output from the verified local archive.
  const source = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  process.stdout.write(addGraphqlRestoreDependency(readFileSync(0, 'utf8'), source));
}
