-- ══════════════════════════════════════════════════════════════
-- NEXCELL SUPABASE SCHEMA (Postgres Tables, RLS & Storage Bucket)
-- Run this entire script once in Supabase Dashboard -> SQL Editor
-- ══════════════════════════════════════════════════════════════

-- 1. FORMS TABLE (Stores form definitions + registry metadata)
create table if not exists public.forms (
  id text primary key,
  slug text unique not null,
  title text not null default 'Untitled Form',
  description text not null default '',
  status text not null default 'draft' check (status in ('draft', 'published', 'closed')),
  is_default boolean not null default false,
  schema jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_forms_slug on public.forms (slug);
create index if not exists idx_forms_status on public.forms (status);

-- 2. SUBMISSIONS TABLE (Stores form submissions, payment info & QR check-in state)
create table if not exists public.submissions (
  id text primary key,
  form_id text not null,
  team_id text,
  user_id uuid references auth.users (id) on delete set null,
  user_email text,
  user_name text,
  auth_provider text check (auth_provider in ('google', 'github', null)),
  status text not null default 'pending',
  attendance boolean not null default false,
  payment_status text not null default 'pending',
  checked_in_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_submissions_form_id on public.submissions (form_id);
create index if not exists idx_submissions_team_id on public.submissions (team_id);
create index if not exists idx_submissions_user_id on public.submissions (user_id);
create index if not exists idx_submissions_created_at on public.submissions (created_at desc);

-- 3. SITE CONTENT TABLE (Stores CMS configuration)
create table if not exists public.site_content (
  key text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 4. PERMISSIONS & ROW LEVEL SECURITY (RLS)
grant usage on schema public to anon, authenticated, service_role;
grant all on table public.forms, public.submissions, public.site_content to service_role;
grant select on table public.forms, public.site_content to anon, authenticated;
grant select, insert on table public.submissions to authenticated;

alter table public.forms enable row level security;
alter table public.submissions enable row level security;
alter table public.site_content enable row level security;

-- Public can read published forms
drop policy if exists "Public read published forms" on public.forms;
create policy "Public read published forms"
  on public.forms for select
  using (status = 'published');

-- Signed-in users (Google / GitHub) can view & insert their own submissions
drop policy if exists "Users read own submissions" on public.submissions;
create policy "Users read own submissions"
  on public.submissions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own submissions" on public.submissions;
create policy "Users insert own submissions"
  on public.submissions for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Public can read site_content
drop policy if exists "Public read site content" on public.site_content;
create policy "Public read site content"
  on public.site_content for select
  using (true);

-- 5. STORAGE BUCKET FOR RECEIPTS, IDS & UPLOADS
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'nexcell-uploads',
  'nexcell-uploads',
  true,
  10485760,
  array[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public read access for uploaded files (receipts/IDs viewed in tickets/admin)
drop policy if exists "Public read nexcell-uploads" on storage.objects;
create policy "Public read nexcell-uploads"
  on storage.objects for select
  using (bucket_id = 'nexcell-uploads');
