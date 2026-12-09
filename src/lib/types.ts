export type GenderType = 'male' | 'female' | 'mixed';
export type RaceFormat = 'prelim_to_final' | 'direct_final';
export type LaneStatus = 'normal' | 'DNS' | 'DNF';
export type Stage = 'prelim' | 'final';

export interface EventRow {
  id: string;
  name: string;
  gender_type: GenderType;
  race_format: RaceFormat;
  qualify_count: number;
  lane_count: number;
  award_count: number;
  sort_order: number;
  updated_at: number;
}

export interface HeatRow {
  id: string;
  event_id: string;
  name: string;
  stage: Stage;
  sort_order: number;
  updated_at: number;
}

export interface LaneRow {
  id: string; // `${heat_id}:${lane_no}`
  heat_id: string;
  lane_no: number;
  class_name: string;
  student_name: string;
  time_ms: number | null;
  status: LaneStatus;
  note: string;
  updated_at: number;
}

/** 全校學生名冊（獨立於賽程；用於下拉選單排道與匯入時自動補班級） */
export interface StudentRow {
  id: string;
  grade: number; // 1～9（一年級～九年級）
  class_name: string; // 班級，非必填（小校可留空）
  gender: 'male' | 'female';
  name: string;
  /** 已畢業（封存）：不再出現在排道選單與分組，但資料保留 */
  is_archived?: boolean;
  updated_at: number;
}

export type TableName = 'events' | 'heats' | 'lanes' | 'students';
/** 內部邏輯名稱（本機狀態 / 佇列使用），處理順序＝父 → 子（students 獨立，放最後） */
export const TABLE_NAMES: TableName[] = ['events', 'heats', 'lanes', 'students'];

/**
 * Supabase 實際資料表名稱（共用資料庫的命名空間隔離）。
 * 所有 supabase.from(...) 與 Realtime 訂閱都必須透過這個常數，不可直接寫字串。
 */
export const TABLES: Record<TableName, string> = {
  events: 'sports_timer_events',
  heats: 'sports_timer_heats',
  lanes: 'sports_timer_lanes',
  students: 'sports_timer_students',
};

/** Realtime channel 名稱 */
export const REALTIME_CHANNEL = 'sports-timer-sync';

/** localStorage key 前綴 */
export const LS_PREFIX = 'sports_timer_';

export interface RowMap {
  events: EventRow;
  heats: HeatRow;
  lanes: LaneRow;
  students: StudentRow;
}

export interface DB {
  events: Record<string, EventRow>;
  heats: Record<string, HeatRow>;
  lanes: Record<string, LaneRow>;
  students: Record<string, StudentRow>;
}

/** 待同步佇列的一筆異動（實際資料取自最新的本機狀態） */
export interface SyncOp {
  table: TableName;
  id: string;
  op: 'upsert' | 'delete';
  ts: number;
}

export interface PersistState extends DB {
  queue: Record<string, SyncOp>; // key = `${table}:${id}`
}

export interface BackupFile {
  app: 'sports-day-timer';
  version: 2;
  exported_at: string;
  events: EventRow[];
  heats: HeatRow[];
  lanes: LaneRow[];
  students?: StudentRow[]; // 舊版備份沒有此欄位
}
