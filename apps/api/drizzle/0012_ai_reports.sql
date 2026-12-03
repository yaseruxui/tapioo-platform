CREATE TABLE "ai_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"survey_id" uuid NOT NULL,
	"created_by" uuid,
	"language" text NOT NULL,
	"range_from" timestamp with time zone,
	"range_to" timestamp with time zone,
	"responses" integer NOT NULL,
	"comments" integer NOT NULL,
	"average_score" real,
	"report" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_reports" ADD CONSTRAINT "ai_reports_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_reports" ADD CONSTRAINT "ai_reports_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_reports" ADD CONSTRAINT "ai_reports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_reports_survey_idx" ON "ai_reports" USING btree ("survey_id","created_at");--> statement-breakpoint
ALTER TABLE "ai_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tapioo_api') THEN
  CREATE POLICY api_all ON ai_reports FOR ALL TO tapioo_api USING (true) WITH CHECK (true);
  GRANT SELECT, INSERT, UPDATE, DELETE ON ai_reports TO tapioo_api;
END IF; END $$;
