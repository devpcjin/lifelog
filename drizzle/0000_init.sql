CREATE TABLE "raw_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "raw_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sleep_sessions" (
	"wake_date" date PRIMARY KEY NOT NULL,
	"sleep_start" timestamp with time zone NOT NULL,
	"sleep_end" timestamp with time zone NOT NULL,
	"core_min" integer DEFAULT 0 NOT NULL,
	"deep_min" integer DEFAULT 0 NOT NULL,
	"rem_min" integer DEFAULT 0 NOT NULL,
	"awake_min" integer DEFAULT 0 NOT NULL,
	"awake_count" integer DEFAULT 0 NOT NULL,
	"asleep_min" integer GENERATED ALWAYS AS (core_min + deep_min + rem_min) STORED,
	"raw_event_id" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sleep_sessions_check" CHECK ("sleep_sessions"."sleep_end" > "sleep_sessions"."sleep_start")
);
--> statement-breakpoint
ALTER TABLE "sleep_sessions" ADD CONSTRAINT "sleep_sessions_raw_event_id_raw_events_id_fk" FOREIGN KEY ("raw_event_id") REFERENCES "public"."raw_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_raw_events_kind_received_at" ON "raw_events" USING btree ("kind","received_at");