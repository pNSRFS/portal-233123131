-- Execute este arquivo no SQL Editor do Supabase.
create extension if not exists pgcrypto;

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'Avisos',
  body text not null,
  image_url text,
  external_url text,
  published boolean not null default true,
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.site_settings (
  id integer primary key check (id = 1),
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.site_settings(id,value) values (1,'{}'::jsonb) on conflict (id) do nothing;

create or replace function public.is_parish_admin()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.admins where user_id=auth.uid()); $$;

alter table public.admins enable row level security;
alter table public.posts enable row level security;
alter table public.site_settings enable row level security;

drop policy if exists "admins read own row" on public.admins;
create policy "admins read own row" on public.admins for select to authenticated using (user_id=auth.uid());
drop policy if exists "public reads published posts" on public.posts;
create policy "public reads published posts" on public.posts for select to anon, authenticated using (published=true or public.is_parish_admin());
drop policy if exists "admins insert posts" on public.posts;
create policy "admins insert posts" on public.posts for insert to authenticated with check (public.is_parish_admin());
drop policy if exists "admins update posts" on public.posts;
create policy "admins update posts" on public.posts for update to authenticated using (public.is_parish_admin()) with check (public.is_parish_admin());
drop policy if exists "admins delete posts" on public.posts;
create policy "admins delete posts" on public.posts for delete to authenticated using (public.is_parish_admin());
drop policy if exists "public reads settings" on public.site_settings;
create policy "public reads settings" on public.site_settings for select to anon, authenticated using (true);
drop policy if exists "admins update settings" on public.site_settings;
create policy "admins update settings" on public.site_settings for all to authenticated using (public.is_parish_admin()) with check (public.is_parish_admin());

-- Bucket público para as fotos exibidas no jornal.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('parish-images','parish-images',true,10485760,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
drop policy if exists "public read parish images" on storage.objects;
create policy "public read parish images" on storage.objects for select to anon,authenticated using (bucket_id='parish-images');
drop policy if exists "admins upload parish images" on storage.objects;
create policy "admins upload parish images" on storage.objects for insert to authenticated with check (bucket_id='parish-images' and public.is_parish_admin());
drop policy if exists "admins update parish images" on storage.objects;
create policy "admins update parish images" on storage.objects for update to authenticated using (bucket_id='parish-images' and public.is_parish_admin()) with check (bucket_id='parish-images' and public.is_parish_admin());
drop policy if exists "admins delete parish images" on storage.objects;
create policy "admins delete parish images" on storage.objects for delete to authenticated using (bucket_id='parish-images' and public.is_parish_admin());

-- PRIMEIRO ADMINISTRADOR:
-- 1) Crie o usuário em Authentication > Users > Add user no painel Supabase.
-- 2) Copie o UUID desse usuário e execute:
-- insert into public.admins(user_id,email) values ('UUID_DO_USUARIO','seu@email.com');
-- Depois disso, ele poderá criar outros administradores pelo painel do jornal.
