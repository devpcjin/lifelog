-- drizzle-kit은 기존 PK 이름을 알 수 없어 직접 채웠다 (Postgres 기본 이름 <table>_pkey).
ALTER TABLE "sleep_sessions" DROP CONSTRAINT "sleep_sessions_pkey";--> statement-breakpoint
ALTER TABLE "sleep_sessions" ADD COLUMN "id" bigint PRIMARY KEY NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "sleep_sessions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
CREATE INDEX "idx_sleep_sessions_wake_date" ON "sleep_sessions" USING btree ("wake_date");--> statement-breakpoint
ALTER TABLE "sleep_sessions" ADD CONSTRAINT "sleep_sessions_sleep_start_unique" UNIQUE("sleep_start");
