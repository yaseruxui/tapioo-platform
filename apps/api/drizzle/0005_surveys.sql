CREATE TYPE "public"."survey_status" AS ENUM('DRAFT', 'LAUNCHING', 'COMPLETE');--> statement-breakpoint
CREATE TYPE "public"."survey_type" AS ENUM('BASIC', 'GMB_STANDARD', 'GMB_INTEGRATION', 'EMAIL');--> statement-breakpoint
CREATE TABLE "results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pub_id" text NOT NULL,
	"survey_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"language" text NOT NULL,
	"source" text DEFAULT 'LINK' NOT NULL,
	"platform" text DEFAULT 'TAPIOO' NOT NULL,
	"score" real,
	"answers" jsonb NOT NULL,
	"viewed" boolean DEFAULT false NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "share_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"survey_id" uuid NOT NULL,
	"code" text NOT NULL,
	"source" text DEFAULT 'LINK' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "surveys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pub_id" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"type" "survey_type" NOT NULL,
	"status" "survey_status" DEFAULT 'DRAFT' NOT NULL,
	"name" text NOT NULL,
	"content" jsonb NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"end_date" timestamp with time zone,
	"max_results" integer,
	"launched_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "results" ADD CONSTRAINT "results_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "results" ADD CONSTRAINT "results_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "results_pub_idx" ON "results" USING btree ("pub_id");--> statement-breakpoint
CREATE INDEX "results_survey_at_idx" ON "results" USING btree ("survey_id","submitted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "share_links_code_idx" ON "share_links" USING btree ("code");--> statement-breakpoint
CREATE INDEX "share_links_survey_idx" ON "share_links" USING btree ("survey_id");--> statement-breakpoint
CREATE UNIQUE INDEX "surveys_pub_idx" ON "surveys" USING btree ("pub_id");--> statement-breakpoint
CREATE INDEX "surveys_customer_idx" ON "surveys" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "surveys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "share_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "results" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY api_all ON surveys FOR ALL TO tapioo_api USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY api_all ON share_links FOR ALL TO tapioo_api USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY api_all ON results FOR ALL TO tapioo_api USING (true) WITH CHECK (true);
