CREATE TABLE "pos_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"survey_id" uuid NOT NULL,
	"key_id" uuid,
	"token" text NOT NULL,
	"sale" jsonb NOT NULL,
	"order_no" text NOT NULL,
	"result_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pos_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"survey_id" uuid NOT NULL,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"hash" text NOT NULL,
	"created_by" uuid,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "results" ADD COLUMN "sale" jsonb;--> statement-breakpoint
ALTER TABLE "pos_invoices" ADD CONSTRAINT "pos_invoices_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_invoices" ADD CONSTRAINT "pos_invoices_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_invoices" ADD CONSTRAINT "pos_invoices_key_id_pos_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."pos_keys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_invoices" ADD CONSTRAINT "pos_invoices_result_id_results_id_fk" FOREIGN KEY ("result_id") REFERENCES "public"."results"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_keys" ADD CONSTRAINT "pos_keys_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_keys" ADD CONSTRAINT "pos_keys_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_keys" ADD CONSTRAINT "pos_keys_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pos_invoices_token_idx" ON "pos_invoices" USING btree ("token");--> statement-breakpoint
CREATE UNIQUE INDEX "pos_invoices_order_idx" ON "pos_invoices" USING btree ("customer_id","survey_id","order_no");--> statement-breakpoint
CREATE UNIQUE INDEX "pos_keys_hash_idx" ON "pos_keys" USING btree ("hash");--> statement-breakpoint
CREATE INDEX "pos_keys_customer_idx" ON "pos_keys" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "pos_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pos_invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tapioo_api') THEN
  CREATE POLICY api_all ON pos_keys FOR ALL TO tapioo_api USING (true) WITH CHECK (true);
  CREATE POLICY api_all ON pos_invoices FOR ALL TO tapioo_api USING (true) WITH CHECK (true);
  GRANT SELECT, INSERT, UPDATE, DELETE ON pos_keys, pos_invoices TO tapioo_api;
END IF; END $$;
