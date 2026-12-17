create schema if not exists hanyu;
revoke all on schema hanyu from public, anon, authenticated;

create table hanyu.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role text not null default 'student' check (role in ('student','teacher','admin')),
  created_at timestamptz not null default now()
);
create table hanyu.teacher_requests (
  user_id uuid primary key references hanyu.profiles(id),
  note text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);
create table hanyu.classes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references hanyu.profiles(id),
  name text not null,
  description text not null default '',
  invite_code text not null unique,
  requires_approval boolean not null default true,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table hanyu.class_members (
  class_id uuid not null references hanyu.classes(id),
  user_id uuid not null references hanyu.profiles(id),
  status text not null check (status in ('pending','active','removed')),
  primary key (class_id,user_id)
);
create table hanyu.announcements (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references hanyu.classes(id),
  body text not null,
  created_at timestamptz not null default now()
);
create table hanyu.courses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references hanyu.profiles(id),
  title text not null,
  description text not null default '',
  is_public boolean not null default false,
  source_key text unique
);
create table hanyu.lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references hanyu.courses(id),
  position integer not null check (position > 0),
  unique(course_id, position)
);
create table hanyu.lesson_versions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references hanyu.lessons(id),
  title text not null,
  sections jsonb not null check (jsonb_typeof(sections) = 'array'),
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index lesson_one_draft on hanyu.lesson_versions(lesson_id) where published_at is null;
create table hanyu.class_courses (
  class_id uuid not null references hanyu.classes(id),
  course_id uuid not null references hanyu.courses(id),
  primary key(class_id,course_id)
);
create table hanyu.lesson_progress (
  user_id uuid not null references hanyu.profiles(id),
  lesson_id uuid not null references hanyu.lessons(id),
  completed_at timestamptz not null default now(),
  primary key(user_id,lesson_id)
);
create table hanyu.questions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references hanyu.profiles(id),
  source_key text unique,
  content jsonb not null,
  created_at timestamptz not null default now()
);
create table hanyu.assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references hanyu.classes(id),
  title text not null,
  questions jsonb not null,
  duration_minutes integer check(duration_minutes between 1 and 240),
  opens_at timestamptz not null default now(),
  due_at timestamptz not null check (due_at > opens_at),
  created_at timestamptz not null default now()
);
create table hanyu.assignment_recipients (
  assignment_id uuid not null references hanyu.assignments(id),
  user_id uuid not null references hanyu.profiles(id),
  primary key(assignment_id,user_id)
);
create table hanyu.submissions (
  assignment_id uuid not null,
  user_id uuid not null,
  answers jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  submitted_at timestamptz,
  objective_score integer,
  manual_score integer,
  feedback text,
  published_at timestamptz,
  primary key(assignment_id,user_id),
  foreign key (assignment_id,user_id) references hanyu.assignment_recipients(assignment_id,user_id)
);
create table hanyu.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid not null references hanyu.profiles(id),
  action text not null,
  subject text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table hanyu.class_sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references hanyu.classes(id),
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at)
);
create table hanyu.attendance (
  session_id uuid not null references hanyu.class_sessions(id),
  user_id uuid not null references hanyu.profiles(id),
  status text not null check (status in ('present','late','absent')),
  primary key(session_id,user_id)
);
create table hanyu.media_assets (
  id uuid primary key,
  class_id uuid not null references hanyu.classes(id),
  assignment_id uuid references hanyu.assignments(id),
  owner_id uuid not null references hanyu.profiles(id),
  object_path text not null unique,
  filename text not null,
  created_at timestamptz not null default now()
);
create table hanyu.legacy_progress (
  user_id uuid primary key references hanyu.profiles(id),
  snapshot jsonb not null,
  imported_at timestamptz not null default now()
);

create index on hanyu.classes(owner_id);
create index on hanyu.class_members(user_id,class_id);
create index on hanyu.assignments(class_id,due_at);
create index on hanyu.assignment_recipients(user_id,assignment_id);
create index on hanyu.submissions(deadline_at) where submitted_at is null and deadline_at is not null;
create index on hanyu.lesson_versions(lesson_id,published_at desc);
create index on hanyu.class_sessions(class_id,starts_at);

do $$
declare row record;
begin
  for row in select tablename from pg_tables where schemaname = 'hanyu' loop
    execute format('alter table hanyu.%I enable row level security', row.tablename);
  end loop;
end $$;

revoke all on all tables in schema hanyu from public, anon, authenticated;
