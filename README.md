# 校園運動會計時與排名（React + TypeScript + Tailwind + Supabase）

離線優先：所有操作先寫入 `localStorage`，再於背景同步到 Supabase；斷網不中斷，連線後自動補送。

## 快速開始

```bash
npm install
cp .env.example .env     # 填入 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY（不填 = 僅本機模式，功能全可用）
npm run dev
```

1. Supabase 後台 → SQL Editor → 貼上 `supabase/schema.sql` → Run（只會建立 `sports_timer_` 開頭的物件，可重複執行，不影響共用資料庫中的其他專案）
2. 打開網站 → 「名單」頁 → 「載入範例資料」→ 即可測試計時、預賽轉決賽、排名
3. 司儀平板開 `https://你的網址/#/mc`（唯讀、即時更新）；裁判平板開 `https://你的網址/`

## 部署到 Vercel
匯入 Git 倉庫（Framework 自動偵測 Vite）→ Environment Variables 填入兩個 `VITE_SUPABASE_*` → Deploy。
路由使用 hash（`#/mc`），不需額外 rewrite 設定。

## 檔案結構
```
supabase/schema.sql          sports_timer_ 前綴資料表 + Realtime（僅 ADD TABLE）+ 開發用 RLS
src/lib/                     types / logic（排名、並列、晉級、廣播稿）/ importer / exporter / supabase client
src/store/store.ts           本機狀態 + localStorage + Sync Queue + 領域操作（swapPeople、generateFinal…）
src/store/sync.ts            同步引擎（上傳佇列、Realtime、補拉、狀態燈）
src/store/timer.ts           performance.now() 計時核心
src/hooks/                   useSync（離線同步）、useWakeLock
src/components/              LaneCard、FinalDialog（產生決賽）、LaneEditDialog、SyncBadge…
src/pages/                   TimingPage、RosterPage、RankingPage、DataPage、MCBoard（司儀台）
```

## 資料結構
- `sports_timer_events`：name、gender_type(male/female/mixed)、race_format(prelim_to_final/direct_final)、qualify_count(預設 5)、lane_count、award_count
- `sports_timer_heats`：event_id、name、stage(prelim/final)、sort_order
- `sports_timer_lanes`：id=`<heat_id>:<lane_no>`、class_name、student_name、time_ms、status(normal/DNS/DNF)、note
- 名次一律由成績即時計算（同秒並列：1,2,2,4），不存進資料庫，所以「對調姓名」只換人、不動秒數。

## 同步規則
- 寫入：localStorage → Sync Queue → 批次 upsert（父→子）/ delete（子→父），成功後才從佇列移除。
- 衝突：以 `updated_at`（毫秒）後寫者勝；本機尚有待送異動的資料不會被遠端覆蓋。請讓各裝置時間保持自動校時。
- 建議運動會當天只讓一台裝置負責同一組的計時，避免兩人同時改同一跑道。
- 刪除透過 Realtime 傳播；若某台裝置斷線期間別台刪了資料，到「資料」頁用「以雲端為準」重新下載。

## 安全提醒
`schema.sql` 的 RLS 為開發用（anon 可讀寫）；PIN 碼只防誤觸，不是安全機制。

## 命名空間隔離
- 資料表、索引、constraint、policy 全部以 `sports_timer_` 開頭；不建立任何 function / trigger。
- 前端實際表名集中在 `src/lib/types.ts` 的 `TABLES`，Realtime channel 為 `sports-timer-sync`，localStorage key 前綴為 `sports_timer_`。
- 舊版 localStorage 資料（`sports-day-timer/v2`）會在首次開啟時自動搬移到新 key。
