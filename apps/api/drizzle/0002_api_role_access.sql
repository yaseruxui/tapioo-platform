-- The API logs in as its own role, tapioo_api. Its LOGIN and password are set
-- outside the repo (on the database host); here it only gets table access and
-- an explicit RLS policy per table. Other roles (anon/authenticated) stay locked out.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tapioo_api') THEN
    CREATE ROLE tapioo_api NOLOGIN NOINHERIT;
  END IF;
END
$$;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO tapioo_api;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO tapioo_api;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO tapioo_api;--> statement-breakpoint
CREATE POLICY api_all ON customers FOR ALL TO tapioo_api USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY api_all ON users FOR ALL TO tapioo_api USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY api_all ON grants FOR ALL TO tapioo_api USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY api_all ON brand_themes FOR ALL TO tapioo_api USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY api_all ON sessions FOR ALL TO tapioo_api USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY api_all ON activity_log FOR ALL TO tapioo_api USING (true) WITH CHECK (true);
