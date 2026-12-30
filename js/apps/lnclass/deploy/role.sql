-- Le rôle de l'application TypeScript en production : elle lit et écrit les lignes, Rails reste seul maître des tables.
-- À jouer en superutilisateur Postgres, dans la base de l'application, avec le compte de Rails (c'est lui qui crée les tables à venir).
-- Rejouable : deploy/role.ts le joue avant chaque démarrage, puis pose le mot de passe, qui n'est jamais écrit ici.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'lnclass_js') THEN
    CREATE ROLE lnclass_js;
  END IF;
END
$$;
ALTER ROLE lnclass_js LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

REVOKE CREATE ON SCHEMA public FROM PUBLIC, lnclass_js;
GRANT USAGE ON SCHEMA public TO lnclass_js;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lnclass_js;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO lnclass_js;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lnclass_js;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO lnclass_js;

-- pg-boss crée et change ses tables ici, et nulle part ailleurs.
CREATE SCHEMA IF NOT EXISTS lnclass_js_jobs AUTHORIZATION lnclass_js;
ALTER SCHEMA lnclass_js_jobs OWNER TO lnclass_js;
