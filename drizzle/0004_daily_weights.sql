CREATE TABLE "daily_weights" (
	"date" date PRIMARY KEY NOT NULL,
	"weight_kg" numeric(5, 2) NOT NULL,
	"measured_at" timestamp with time zone NOT NULL,
	"raw_event_id" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_weights_weight_kg_check" CHECK ("daily_weights"."weight_kg" between 20 and 300)
);
--> statement-breakpoint
ALTER TABLE "daily_weights" ADD CONSTRAINT "daily_weights_raw_event_id_raw_events_id_fk" FOREIGN KEY ("raw_event_id") REFERENCES "public"."raw_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- MCP get_weight가 lifelog_readonly 계정으로 읽는다. 새 테이블은 기본 권한이 없어 따로 준다.
GRANT SELECT ON daily_weights TO lifelog_readonly;