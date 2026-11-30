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

export type TableName = 'events' | 'heats' | 'lanes';
/** 內部邏輯名稱（本機狀態 / 佇列使用），處理順序＝父 → 子 */
export const TABLE_NAMES: TableName[] = ['events', 'heats', 'lanes'];

/**
 * Supabase 實際資料表名稱（共用資料庫的命名空間隔離）。
 * 所有 supabase.from(...) 與 Realtime 訂閱都必須透過這個常數，不可直接寫字串。
 */
export const TABLES: Record<TableName, string> = {
  events: 'sports_timer_events',
  heats: 'sports_timer_heats',
  lanes: 'sports_timer_lanes',
};

/** Realtime channel 名稱 */
export const REALTIME_CHANNEL = 'sports-timer-sync';

/** localStorage key 前綴 */
export const LS_PREFIX = 'sports_timer_';

export interface RowMap {
  events: EventRow;
  heats: HeatRow;
  lanes: LaneRow;
}

export interface DB {
  events: Record<string, EventRow>;
  heats: Record<string, HeatRow>;
  lanes: Record<string, LaneRow>;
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
}
