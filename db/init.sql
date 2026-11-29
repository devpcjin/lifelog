create table raw_events (
    id bigint generated always as identity primary key,
    kind text not null,
    payload jsonb not null,
    received_at timestamptz not null default now()
);

create index idx_raw_events_kind_received_at on raw_events (kind, received_at);

create table sleep_sessions (
    wake_date    date        primary key,
    sleep_start  timestamptz not null,
    sleep_end    timestamptz not null,
    core_min     integer     not null default 0,
    deep_min     integer     not null default 0,
    rem_min      integer     not null default 0,
    awake_min    integer     not null default 0,
    awake_count  integer     not null default 0,
    asleep_min   integer     generated always as (core_min + deep_min + rem_min) stored,
    raw_event_id bigint      not null references raw_events (id),
    updated_at   timestamptz not null default now(),
    check (sleep_end > sleep_start)
);