-- Deux schémas à côté de l'application, dans chaque copie : `seed` garde l'état de départ, `cmp` note les tables touchées.
-- Le comparateur ne relit et ne remet que celles-là, après chaque requête.
CREATE SCHEMA seed;
CREATE SCHEMA cmp;
CREATE TABLE cmp.touched (name text NOT NULL);
CREATE FUNCTION cmp.touch() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO cmp.touched VALUES (TG_TABLE_NAME); RETURN NULL; END $$;
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('schema_migrations', 'ar_internal_metadata') LOOP
    EXECUTE format('CREATE TABLE seed.%I AS SELECT * FROM public.%I', t, t);
    EXECUTE format('CREATE TRIGGER cmp_touch AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION cmp.touch()', t);
  END LOOP;
END $$;
CREATE TABLE cmp.sequences AS SELECT sequencename AS name, coalesce(last_value, 0) AS value FROM pg_sequences WHERE schemaname = 'public';
