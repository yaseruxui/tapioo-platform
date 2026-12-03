CREATE TABLE "embed_widgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"survey_id" uuid NOT NULL,
	"token" text NOT NULL,
	"text_question_id" text NOT NULL,
	"name_question_id" text,
	"min_stars" integer DEFAULT 4 NOT NULL,
	"min_length" integer DEFAULT 20 NOT NULL,
	"max_items" integer DEFAULT 10 NOT NULL,
	"show_date" boolean DEFAULT true NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "embed_widgets" ADD CONSTRAINT "embed_widgets_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "embed_widgets" ADD CONSTRAINT "embed_widgets_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "embed_widgets_survey_idx" ON "embed_widgets" USING btree ("survey_id");--> statement-breakpoint
CREATE UNIQUE INDEX "embed_widgets_token_idx" ON "embed_widgets" USING btree ("token");--> statement-breakpoint
ALTER TABLE "embed_widgets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tapioo_api') THEN
  CREATE POLICY api_all ON embed_widgets FOR ALL TO tapioo_api USING (true) WITH CHECK (true);
  GRANT SELECT, INSERT, UPDATE, DELETE ON embed_widgets TO tapioo_api;
END IF; END $$;
