-- =====================================================================
-- 校園運動會計時系統 — Supabase 建表腳本（共用資料庫・命名空間隔離版）
-- 使用方式：Supabase 後台 → SQL Editor → New query → 貼上整份 → Run
--
-- 【升級說明】v4 新增 sports_timer_students.is_archived（已畢業封存）；整份重跑即可，或只執行下方 ALTER TABLE ... ADD COLUMN IF NOT EXISTS。
-- 舊版已部署過：直接把整份重新執行一次即可，只會新增 sports_timer_students（含索引、Realtime、RLS），
--   既有三張表與資料不受影響。
--
-- 隔離原則：
--   * 本腳本只建立、只修改 sports_timer_ 開頭的物件
--   * 不含 DROP / TRUNCATE / DELETE / DROP PUBLICATION / FOR ALL TABLES
--   * 全部寫法皆可重複執行（idempotent），重跑不會報錯、也不會動到其他專案
--   * 本專案不需要任何 trigger 或 function：updated_at 由前端寫入毫秒時間戳
--     （用於多裝置「後寫者勝」判斷），所以不會建立任何函式，不可能覆寫別人的函式
-- =====================================================================

-- ---------- 1. 資料表 ----------
-- 主鍵為前端產生的 text id（離線時也能建立資料）。

create table if not exists public.sports_timer_events (
  id            text primary key,
  name          text    not null,                                   -- 例：三年級 60 公尺
  gender_type   text    not null,
  race_format   text    not null,
  qualify_count int     not null default 5,                         -- 預賽晉級決賽人數
  lane_count    int     not null default 8,
  award_count   int     not null default 3,                         -- 頒獎取前幾名
  sort_order    int     not null default 0,
  updated_at    bigint  not null default (extract(epoch from now()) * 1000)::bigint,
  constraint sports_timer_events_gender_chk  check (gender_type in ('male','female','mixed')),
  constraint sports_timer_events_format_chk  check (race_format in ('prelim_to_final','direct_final')),
  constraint sports_timer_events_qualify_chk check (qualify_count >= 1),
  constraint sports_timer_events_lanecnt_chk check (lane_count >= 1),
  constraint sports_timer_events_award_chk   check (award_count >= 1)
);

create table if not exists public.sports_timer_heats (
  id          text primary key,
  event_id    text    not null,
  name        text    not null,                                     -- 例：第一組 / 決賽
  stage       text    not null,
  sort_order  int     not null default 0,
  updated_at  bigint  not null default (extract(epoch from now()) * 1000)::bigint,
  constraint sports_timer_heats_stage_chk check (stage in ('prelim','final')),
  constraint sports_timer_heats_event_fk  foreign key (event_id)
    references public.sports_timer_events(id) on delete cascade
);

-- lane id 在前端為 "<heat_id>:<lane_no>"，確保多台裝置不會重複建立同一跑道
create table if not exists public.sports_timer_lanes (
  id            text primary key,
  heat_id       text    not null,
  lane_no       int     not null,
  class_name    text    not null default '',
  student_name  text    not null default '',
  time_ms       int,                                                -- 毫秒；NULL = 尚未計時
  status        text    not null default 'normal',
  note          text    not null default '',                        -- 例：預賽第 2 名 8.12
  updated_at    bigint  not null default (extract(epoch from now()) * 1000)::bigint,
  constraint sports_timer_lanes_laneno_chk check (lane_no >= 1),
  constraint sports_timer_lanes_status_chk check (status in ('normal','DNS','DNF')),
  constraint sports_timer_lanes_heat_fk    foreign key (heat_id)
    references public.sports_timer_heats(id) on delete cascade,
  constraint sports_timer_lanes_heat_lane_uq unique (heat_id, lane_no)
);

-- 全校學生名冊（下拉選單排道、匯入橫向跑道表時自動補班級）
-- 班級為選填（小校可留空）；grade 為 1～9（一年級～九年級）
create table if not exists public.sports_timer_students (
  id          text primary key,
  grade       int     not null,
  class_name  text    not null default '',
  gender      text    not null,
  name        text    not null,
  is_archived boolean not null default false,
  updated_at  bigint  not null default (extract(epoch from now()) * 1000)::bigint,
  constraint sports_timer_students_grade_chk  check (grade between 1 and 9),
  constraint sports_timer_students_gender_chk check (gender in ('male','female'))
);

-- 【升級安全語法】v3 已建立過名冊表的人：補上「已畢業封存」欄位（既有資料自動為 false，不影響原有欄位與資料）
alter table public.sports_timer_students
  add column if not exists is_archived boolean not null default false;

create index if not exists sports_timer_students_grade_idx on public.sports_timer_students(grade);
create index if not exists sports_timer_students_name_idx  on public.sports_timer_students(name);

create index if not exists sports_timer_heats_event_idx on public.sports_timer_heats(event_id);
create index if not exists sports_timer_lanes_heat_idx  on public.sports_timer_lanes(heat_id);

-- ---------- 2. Realtime Replication（只針對本專案四張表） ----------
-- replica identity full 只影響這四張表，讓 DELETE 事件帶有舊資料
alter table public.sports_timer_events replica identity full;
alter table public.sports_timer_heats  replica identity full;
alter table public.sports_timer_lanes  replica identity full;
alter table public.sports_timer_students replica identity full;

-- 只執行 ALTER PUBLICATION ... ADD TABLE；已加入則略過，因此可重複執行不報錯
do $$
declare t text;
begin
  foreach t in array array['sports_timer_events','sports_timer_heats','sports_timer_lanes','sports_timer_students'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------- 3. RLS（開發測試用：anon 可完全讀寫，僅作用於本專案四張表） ----------
-- ⚠ 代表任何拿到 anon key 的人都能改這四張表的資料。
--   運動會當天內部使用沒問題；長期公開部署請改為「司儀台唯讀 + 裁判端登入」。
alter table public.sports_timer_events enable row level security;
alter table public.sports_timer_heats  enable row level security;
alter table public.sports_timer_lanes  enable row level security;
alter table public.sports_timer_students enable row level security;

-- 政策只在「不存在」時才建立（不使用 DROP POLICY）
do $$
declare t text;
begin
  foreach t in array array['sports_timer_events','sports_timer_heats','sports_timer_lanes','sports_timer_students'] loop
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = t and policyname = 'sports_timer_dev_all'
    ) then
      execute format(
        'create policy sports_timer_dev_all on public.%I for all to anon, authenticated using (true) with check (true)',
        t
      );
    end if;
  end loop;
end $$;

-- ---------- 4.（選用）正式使用時的唯讀政策範例 ----------
-- 先在 Table Editor / SQL 手動移除 sports_timer_dev_all，再改用：
--   create policy sports_timer_public_read  on public.sports_timer_events for select to anon using (true);
--   create policy sports_timer_judge_write  on public.sports_timer_events for all to authenticated using (true) with check (true);
-- heats / lanes 比照辦理，裁判端改用 Supabase Auth 登入。

-- ---------- 5.（選用）移除本專案 ----------
-- 只會移除 sports_timer_ 開頭的四張表（students、lanes → heats → events），請確認後再手動執行：
--   drop table if exists public.sports_timer_students;
--   drop table if exists public.sports_timer_lanes;
--   drop table if exists public.sports_timer_heats;
--   drop table if exists public.sports_timer_events;
