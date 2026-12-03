CREATE TABLE "alert_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"alert_id" uuid NOT NULL,
	"status" text NOT NULL,
	"recipients" uuid[] DEFAULT '{}' NOT NULL,
	"summary" jsonb NOT NULL,
	"email_sent" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "smart_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pub_id" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"created_by" uuid,
	"name" text NOT NULL,
	"target" text NOT NULL,
	"event" text NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"frequency" text NOT NULL,
	"weekday" integer,
	"scope" uuid[] DEFAULT '{}' NOT NULL,
	"recipients" uuid[] DEFAULT '{}' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_run_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alert_logs" ADD CONSTRAINT "alert_logs_alert_id_smart_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."smart_alerts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "smart_alerts" ADD CONSTRAINT "smart_alerts_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "smart_alerts" ADD CONSTRAINT "smart_alerts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alert_logs_alert_idx" ON "alert_logs" USING btree ("alert_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "smart_alerts_pub_idx" ON "smart_alerts" USING btree ("pub_id");--> statement-breakpoint
CREATE INDEX "smart_alerts_customer_idx" ON "smart_alerts" USING btree ("customer_id","event");--> statement-breakpoint
ALTER TABLE "smart_alerts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "alert_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tapioo_api') THEN
  CREATE POLICY api_all ON smart_alerts FOR ALL TO tapioo_api USING (true) WITH CHECK (true);
  CREATE POLICY api_all ON alert_logs FOR ALL TO tapioo_api USING (true) WITH CHECK (true);
  GRANT SELECT, INSERT, UPDATE, DELETE ON smart_alerts, alert_logs TO tapioo_api;
END IF; END $$;
