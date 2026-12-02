CREATE TABLE "stand_clicks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stand_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pub_id" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"destination_type" text DEFAULT 'survey' NOT NULL,
	"survey_id" uuid,
	"destination_url" text,
	"location" text,
	"holder_id" uuid,
	"active" boolean DEFAULT true NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stand_clicks" ADD CONSTRAINT "stand_clicks_stand_id_stands_id_fk" FOREIGN KEY ("stand_id") REFERENCES "public"."stands"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stands" ADD CONSTRAINT "stands_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stands" ADD CONSTRAINT "stands_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stands" ADD CONSTRAINT "stands_holder_id_users_id_fk" FOREIGN KEY ("holder_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stand_clicks_stand_at_idx" ON "stand_clicks" USING btree ("stand_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "stands_code_idx" ON "stands" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "stands_pub_idx" ON "stands" USING btree ("pub_id");--> statement-breakpoint
CREATE INDEX "stands_customer_idx" ON "stands" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "stands" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stand_clicks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tapioo_api') THEN
  CREATE POLICY api_all ON stands FOR ALL TO tapioo_api USING (true) WITH CHECK (true);
  CREATE POLICY api_all ON stand_clicks FOR ALL TO tapioo_api USING (true) WITH CHECK (true);
  GRANT SELECT, INSERT, UPDATE, DELETE ON stands, stand_clicks TO tapioo_api;
END IF; END $$;
