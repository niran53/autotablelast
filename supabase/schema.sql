-- โครงสร้างฐานข้อมูลสำหรับระบบจัดตารางสอนอัตโนมัติ
-- วิธีใช้: Supabase > SQL Editor > New query > วางไฟล์นี้ทั้งหมด > Run

create extension if not exists pgcrypto;

-- ชุดข้อมูลนำเข้า (ครู กลุ่มเรียน ห้อง รายวิชา การตั้งค่า) เก็บเป็น JSON ทั้งชุด
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  dataset jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ผลการจัดตารางแต่ละครั้ง
create table if not exists public.timetables (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  name text not null,
  term text,
  result jsonb not null,
  verification jsonb,
  score numeric,
  hard_failed integer,
  created_at timestamptz not null default now()
);

create index if not exists timetables_project_idx on public.timetables (project_id, created_at desc);
create index if not exists projects_updated_idx on public.projects (updated_at desc);

-- เปิด Row Level Security
alter table public.projects enable row level security;
alter table public.timetables enable row level security;

-- นโยบายแบบไม่ต้องล็อกอิน: ผู้ที่มี anon key (คือทุกคนที่เปิดเว็บ) อ่าน เพิ่ม แก้ไข ลบได้
-- เหมาะกับการใช้งานภายในแผนก หากต้องการจำกัดสิทธิ์ภายหลัง ให้เปลี่ยนเป็นนโยบายที่ใช้ auth.uid()
drop policy if exists "public read projects" on public.projects;
drop policy if exists "public write projects" on public.projects;
drop policy if exists "public read timetables" on public.timetables;
drop policy if exists "public write timetables" on public.timetables;

create policy "public read projects" on public.projects for select to anon using (true);
create policy "public write projects" on public.projects for all to anon using (true) with check (true);
create policy "public read timetables" on public.timetables for select to anon using (true);
create policy "public write timetables" on public.timetables for all to anon using (true) with check (true);
