-- MCP용 읽기 전용 계정. 비밀번호는 저장소에 두지 않고 pnpm db:migrate가 .env의 DATABASE_URL_READONLY로 설정한다.
-- 역할은 DB가 아니라 클러스터 전체에 속해서, 이미 있으면 건너뛴다.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'lifelog_readonly') THEN
    CREATE ROLE lifelog_readonly LOGIN;
  END IF;
END
$$;--> statement-breakpoint
GRANT CONNECT ON DATABASE lifelog TO lifelog_readonly;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO lifelog_readonly;--> statement-breakpoint
GRANT SELECT ON sleep_sessions TO lifelog_readonly;
