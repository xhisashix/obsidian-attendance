import type { CategorySummary, DailyParseResult, RawLogEntry } from "./types";

export const LOG_LINE_REGEX = /^-\s*(\d{1,2}:\d{2})\s+(.+)$/;
export const DETAIL_REGEX = /^\[([^\]]+)\]\s*\[([^\]]+)\]\s*(.*)$/;
export const TIME_INPUT_REGEX = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export function toMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(":").map(Number);
  return h * 60 + m;
}

export function formatHours(mins: number): string {
  return `${(mins / 60).toFixed(2)} h`;
}

export function formatHM(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}時間${m > 0 ? `${m}分` : ""}` : `${m}分`;
}

export function formatYearMonth(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function normalizeMonth(value: unknown): string | null {
  if (!value) return null;

  if (typeof value === "string") {
    const text = value.trim();
    const match = text.match(/^(\d{4})-(\d{1,2})/);
    if (match) {
      const month = Number(match[2]);
      if (month >= 1 && month <= 12) {
        return `${match[1]}-${String(month).padStart(2, "0")}`;
      }
      return null;
    }

    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) {
      return formatYearMonth(parsed);
    }
    return null;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : formatYearMonth(value);
  }

  if (typeof value === "object") {
    const obj = value as { year?: unknown; month?: unknown };
    if (
      (typeof obj.year === "number" || typeof obj.year === "string") &&
      (typeof obj.month === "number" || typeof obj.month === "string")
    ) {
      const y = String(obj.year).trim();
      const m = Number(obj.month);
      if (/^\d{4}$/.test(y) && Number.isInteger(m) && m >= 1 && m <= 12) {
        return `${y}-${String(m).padStart(2, "0")}`;
      }
    }
    return null;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : formatYearMonth(parsed);
  }

  return null;
}

export function shiftMonth(monthStr: string, delta: number): string {
  const match = monthStr.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthStr;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1 + delta;
  const shifted = new Date(year, monthIndex, 1);
  return formatYearMonth(shifted);
}

export function extractSectionLogs(
  content: string,
  targetHeading: string,
  fallbackToFullContent = false,
): RawLogEntry[] {
  const lines = content.split("\n");
  const trimmedHeading = targetHeading.trim();

  let hasHeading = false;
  let inSection = false;
  const rawLogs: RawLogEntry[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmedHeading && trimmed === trimmedHeading) {
      hasHeading = true;
      inSection = true;
      continue;
    }
    if (inSection && trimmed.startsWith("#")) {
      break;
    }
    if (inSection && trimmed.startsWith("-")) {
      const match = trimmed.match(LOG_LINE_REGEX);
      if (match) {
        rawLogs.push({
          time: match[1],
          mins: toMinutes(match[1]),
          text: match[2],
        });
      }
    }
  }

  if (!hasHeading && fallbackToFullContent) {
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("-")) continue;
      const match = trimmed.match(LOG_LINE_REGEX);
      if (match) {
        rawLogs.push({
          time: match[1],
          mins: toMinutes(match[1]),
          text: match[2],
        });
      }
    }
  }

  return rawLogs;
}

export function parseDailyLogs(
  content: string,
  options: { targetHeading: string; fallbackToFullContent?: boolean },
): DailyParseResult {
  const rawLogs = extractSectionLogs(
    content,
    options.targetHeading,
    options.fallbackToFullContent ?? false,
  );

  // 遡って追記した場合でも時系列になるよう時刻順でソート
  rawLogs.sort((a, b) => a.mins - b.mins);

  const records: DailyParseResult["records"] = [];
  const jobTotals: Record<string, number> = {};
  const catTotals: Record<string, CategorySummary> = {};
  const errors: string[] = [];
  let totalMins = 0;

  if (rawLogs.length > 0 && !rawLogs[0].text.startsWith("[開始]")) {
    errors.push("始業 `[開始]` 抜け");
  }

  for (let i = 1; i < rawLogs.length; i++) {
    const prev = rawLogs[i - 1];
    const current = rawLogs[i];
    const duration = current.mins - prev.mins;

    if (duration <= 0) continue;

    // ① current（今回の終了行）自体が [開始] や [休憩] の場合はタスク終了ではないためスキップ
    if (current.text.startsWith("[開始]") || current.text.startsWith("[休憩]")) {
      continue;
    }

    // ② prev（開始行）が [終了] の場合もデータとして不正なのでスキップ
    if (prev.text.startsWith("[終了]")) {
      continue;
    }

    const detailMatch = current.text.match(DETAIL_REGEX);
    if (detailMatch) {
      const jobCode = detailMatch[1].trim();
      const category = detailMatch[2].trim();
      const comment = detailMatch[3].trim();

      records.push({
        jobCode,
        category,
        start: prev.time,
        end: current.time,
        mins: duration,
        comment,
      });

      totalMins += duration;
      jobTotals[jobCode] = (jobTotals[jobCode] || 0) + duration;

      const key = `${jobCode}__${category}`;
      if (!catTotals[key]) {
        catTotals[key] = { jobCode, category, mins: 0, count: 0 };
      }
      catTotals[key].mins += duration;
      catTotals[key].count += 1;
    } else if (!current.text.startsWith("[終了]")) {
      errors.push(`記法エラー: \`${current.text}\``);
    }
  }

  const lastLogTime =
    rawLogs.length > 0 ? rawLogs[rawLogs.length - 1].time : null;

  return {
    rawLogs,
    records,
    totalMins,
    lastLogTime,
    jobTotals,
    catTotals,
    errors,
  };
}

export function getLastLogTime(
  content: string,
  targetHeading: string,
): string | null {
  const logs = extractSectionLogs(content, targetHeading, false);
  if (logs.length === 0) return null;
  logs.sort((a, b) => a.mins - b.mins);
  return logs[logs.length - 1].time;
}

export function insertLogLine(
  content: string,
  targetHeading: string,
  newLogLine: string,
): string {
  const trimmedHeading = targetHeading.trim();
  const fileLines = content.split("\n");
  const headingIndex = fileLines.findIndex(
    (line) => line.trim() === trimmedHeading,
  );

  if (headingIndex === -1) {
    const base = content.trimEnd();
    return base
      ? `${base}\n\n${trimmedHeading}\n${newLogLine}\n`
      : `${trimmedHeading}\n${newLogLine}\n`;
  }

  let insertIndex = headingIndex + 1;
  for (let i = headingIndex + 1; i < fileLines.length; i++) {
    if (fileLines[i].trim().startsWith("#")) break;
    if (fileLines[i].trim().startsWith("- ")) {
      insertIndex = i + 1;
    } else if (
      insertIndex === headingIndex + 1 &&
      fileLines[i].trim() === ""
    ) {
      insertIndex = i + 1;
    }
  }

  fileLines.splice(insertIndex, 0, newLogLine);
  return fileLines.join("\n");
}
