-- DeepStudy learning data. NOT applied to any hosted Supabase project.
-- Auth is email OTP via Supabase Auth (auth.users). This file does not
-- create a project, a user, or an email provider.
-- Apply only after review.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.reading_progress (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  article_id text not null,
  status text not null default 'read' check (status in ('read', 'done')),
  updated_at timestamptz not null default now(),
  unique (user_id, article_id)
);

create table public.saved_words (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  lemma text not null,
  surface text not null,
  article_id text not null,
  context text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, lemma)
);

create table public.grammar_saves (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  article_id text not null,
  paragraph_key text not null,
  sentence text not null,
  explanation text not null,
  created_at timestamptz not null default now(),
  unique (user_id, article_id, paragraph_key)
);

create table public.review_states (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  lemma text not null,
  due_on date not null,
  box smallint not null default 0 check (box between 0 and 2),
  updated_at timestamptz not null default now(),
  unique (user_id, lemma)
);

create index review_states_user_due_idx on public.review_states (user_id, due_on);

create table public.push_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email_enabled boolean not null default false,
  send_hour smallint not null default 8 check (send_hour between 0 and 23),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.reading_progress enable row level security;
alter table public.saved_words enable row level security;
alter table public.grammar_saves enable row level security;
alter table public.review_states enable row level security;
alter table public.push_settings enable row level security;

alter table public.profiles force row level security;
alter table public.reading_progress force row level security;
alter table public.saved_words force row level security;
alter table public.grammar_saves force row level security;
alter table public.review_states force row level security;
alter table public.push_settings force row level security;

create policy profiles_own on public.profiles
  for all to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy reading_progress_own on public.reading_progress
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy saved_words_own on public.saved_words
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy grammar_saves_own on public.grammar_saves
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy review_states_own on public.review_states
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy push_settings_own on public.push_settings
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.profiles, public.reading_progress, public.saved_words,
  public.grammar_saves, public.review_states, public.push_settings
  from anon, public;

grant select, insert, update, delete on public.profiles, public.reading_progress,
  public.saved_words, public.grammar_saves, public.review_states, public.push_settings
  to authenticated;

grant usage, select on sequence
  public.reading_progress_id_seq,
  public.saved_words_id_seq,
  public.grammar_saves_id_seq,
  public.review_states_id_seq
  to authenticated;
