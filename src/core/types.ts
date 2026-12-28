export interface AttendanceSettings {
  dailyNoteFolder: string;
  dailyNoteFormat: string;
  targetHeading: string;
  excludeTemplatesPath: string;
  timeStepMinutes: number;
  dailyTargetHours: number;
  createDailyNoteIfMissing: boolean;
}

export interface RawLogEntry {
  time: string;
  mins: number;
  text: string;
}

export interface AttendanceRecord {
  jobCode: string;
  category: string;
  start: string;
  end: string;
  mins: number;
  comment: string;
}

export interface CategorySummary {
  jobCode: string;
  category: string;
  mins: number;
  count: number;
}

export interface DailyParseResult {
  rawLogs: RawLogEntry[];
  records: AttendanceRecord[];
  totalMins: number;
  lastLogTime: string | null;
  jobTotals: Record<string, number>;
  catTotals: Record<string, CategorySummary>;
  errors: string[];
}

export interface DailySummaryItem {
  fileName: string;
  filePath: string;
  mins: number;
  startTime: string;
  lastTime: string;
  jobTotals: Record<string, number>;
  catTotals: Record<string, CategorySummary>;
}

export interface ErrorNoteItem {
  fileName: string;
  filePath: string;
  reason: string;
}

export interface MonthlyAggregateResult {
  targetMonth: string;
  fileCount: number;
  workedDays: number;
  totalMins: number;
  avgMins: number;
  jobTotals: Record<string, number>;
  catTotals: Record<string, CategorySummary>;
  dailySummaries: DailySummaryItem[];
  errorNotes: ErrorNoteItem[];
}

export interface JobMaster {
  code: string;
  label: string;
  categories: string[];
  order: number;
  active: boolean;
  filePath: string;
}

export type JobMasterMap = Record<string, string>;

export interface AttendanceJsonItem {
  jobCode: string;
  start: string;
  end: string;
  category: string;
  comment: string;
}
