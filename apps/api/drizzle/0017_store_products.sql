CREATE TABLE "store_products" (
	"product_id" text PRIMARY KEY NOT NULL,
	"price" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "store_products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tapioo_api') THEN
  CREATE POLICY api_all ON store_products FOR ALL TO tapioo_api USING (true) WITH CHECK (true);
  GRANT SELECT, INSERT, UPDATE, DELETE ON store_products TO tapioo_api;
END IF; END $$;
