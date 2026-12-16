# 校園運動會計時與排名（React + TypeScript + Tailwind + Supabase）

離線優先：所有操作先寫入 `localStorage`，再於背景同步到 Supabase；斷網不中斷，連線後自動補送。

## 快速開始

```bash
npm install
cp .env.example .env     # 填入 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY（不填 = 僅本機模式，功能全可用）
npm run dev
```

1. （已部署過舊版：直接把新版 `supabase/schema.sql` 整份重跑一次即可，只會新增 `sports_timer_students`）Supabase 後台 → SQL Editor → 貼上 `supabase/schema.sql` → Run（只會建立 `sports_timer_` 開頭的物件，可重複執行，不影響共用資料庫中的其他專案）
2. 打開網站 → 「名單」頁 → 「載入範例資料」→ 即可測試計時、預賽轉決賽、排名
3. **起點**平板開 `https://你的網址/#/mc`（或 `/#/start`，唯讀、即時更新）；**終點**平板開 `https://你的網址/`。右上角切換鈕：終點＝綠色、起點＝藍色，標題列同色，一眼看出目前模式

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

## 免打字排道（v3）
- **匯入橫向跑道表**：「名單 › 賽程與跑道」可上傳學校的 `.xlsx`（掃描所有工作表）或貼上 Excel／Google 試算表內容。自動忽略總標題，辨識項目標題（年級、男／女／混合、含「預賽」＝預賽＋決賽、否則直接決賽）、各組跑道表頭與「姓名」列（秒數／名次列忽略）。空跑道不建立選手，跑道編號與表頭一致。匯入前有預覽，可逐項勾選；已存在的項目預設略過。
- **全校學生名冊**：「名單 › 全校學生名冊」貼上或上傳 `年級, 班級, 性別, 姓名`（或 `年級, 性別, 姓名`，班級非必填）。可依年級／性別檢視、搜尋、增刪改。匯入跑道表時會用姓名比對名冊自動補班級；沒有名冊則帶入項目年級。
- **跑道下拉選單**：名單頁每一道、計時頁的編輯視窗都有「從名冊挑選」：預設只列出符合項目年級＋性別的學生（可切「顯示全部」）；同項目同階段已排入的學生反灰並標示「已排入第一組第 2 道」；仍可手動輸入名冊外的名字。
- **從名冊一鍵分組**：每個項目的「從名冊排道」，設定每組上限人數後平均拆組（10 人、上限 4 → 4／3／3）。
- 計時頁只顯示到最後一位有人的跑道（5 道只排 4 人就只有 4 張卡）。

## 操場實測改版（v6）
- **終點計時頁**：計時數字下方是固定 56px 的主操作區，原地三段切換：超大「開始計時」（手指一碰即起錶）→ 計時中鎖定狀態列（已跑 X / N 道）→ 全組完賽變成「下一組：項目・組別 →」。完賽後 0.5 秒內鎖定防連點；按「復原」取消最後一道會立刻回到計時中。下一組順序：同項目未完賽組別 → 依名單順序往下（到底從頭循環）→ 全部完賽時前往排名頁。預賽最後一組跑完且尚未產生決賽時，左側多一顆「產生本項目決賽」（同秒仍會跳出裁決視窗）。
- **跑道排版**：預設單欄實景橫條（一排一道，超過 6 道自動兩欄，可手動切換）；奇數道磚紅、偶數道天空藍，完賽後仍保留左側色條。「方向：5→1／1→5」一鍵上下反轉，只存在本機 localStorage、不同步。
- **起點檢錄**：道次標籤改為單行膠囊（不斷字），姓名緊貼右側。

## 臨時棄賽與跨學年（v4）
- **計時頁棄賽**：工具列的「編輯工具」按鈕（齒輪）開啟編輯模式，可選「對調人員」或「標記棄賽／編輯」：點跑道一次＝標記缺席／棄賽（DNS；計時中則為中途退賽 DNF），再點一次＝恢復出賽。不必切模式也可**長按任一有人的跑道**開底部選單（棄賽、退賽、恢復出賽、清除秒數、編輯）。棄賽卡片淡灰、顯示大字「棄賽」並鎖定，跑道編號永遠不變；全組未棄賽者都跑完即視為完成。計時中長按需 0.8 秒（避免完賽時手指停留誤開選單）。
- **名單頁**：每一道有「棄賽／恢復出賽」切換，透過 Supabase 即時同步。
- **決賽遞補**：決賽組標記 DNS 時，若預賽＋決賽制且仍有未進決賽的預賽完賽者，會詢問是否由預賽下一順位遞補同一道；原棄賽者記在備註。
- **排名／匯出**：棄賽與退賽不計名次、不參與晉級；排名頁底部列出紀錄，CSV 標註「棄賽（DNS）」「未完賽（DNF）」並新增「備註」欄；司儀台檢錄名單略過棄賽者並註明。
- **跨學年**：名冊頁「新學年全校升級」（六年級封存為已畢業、一～五年級升一級，可選班級百位數 +1 或清空；需輸入「升級」確認，自動存快照可「復原到升級前」，也可下載名冊備份）。名冊匯入有「新增／合併」與「清空並覆蓋全校名冊」兩種模式。資料頁「開新年度運動會」只清賽程與成績、保留名冊。

## 資料結構
- `sports_timer_students`：grade(1～9)、class_name(選填)、gender(male/female)、name
- `sports_timer_events`：name、gender_type(male/female/mixed)、race_format(prelim_to_final/direct_final)、qualify_count(預設 5)、lane_count、award_count
- `sports_timer_heats`：event_id、name、stage(prelim/final)、sort_order
- `sports_timer_lanes`：id=`<heat_id>:<lane_no>`、class_name、student_name、time_ms、status(normal/DNS/DNF)、note
- 名冊資料表若尚未在雲端建立，名冊只存本機，賽程與計時同步不受影響（名單頁會提示）。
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
