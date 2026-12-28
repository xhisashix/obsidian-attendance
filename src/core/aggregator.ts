import { padTime } from "./dailyTimeline";
import { parseDailyLogs } from "./parser";
import type {
  AttendanceJsonItem,
  AttendanceRecord,
  CategorySummary,
  DailySummaryItem,
  ErrorNoteItem,
  MonthlyAggregateResult,
} from "./types";

export interface DailyFileInput {
  fileName: string;
  filePath: string;
  content: string;
}

export function aggregateMonthly(
  dailyFiles: DailyFileInput[],
  targetMonth: string,
  targetHeading: string,
): MonthlyAggregateResult {
  const sortedFiles = [...dailyFiles].sort((a, b) =>
    a.fileName.localeCompare(b.fileName),
  );

  let totalMins = 0;
  let workedDays = 0;
  const jobTotals: Record<string, number> = {};
  const catTotals: Record<string, CategorySummary> = {};
  const dailySummaries: DailySummaryItem[] = [];
  const errorNotes: ErrorNoteItem[] = [];

  for (const file of sortedFiles) {
    const parsed = parseDailyLogs(file.content, {
      targetHeading,
      fallbackToFullContent: false,
    });

    if (parsed.rawLogs.length === 0) continue;

    for (const reason of parsed.errors) {
      errorNotes.push({
        fileName: file.fileName,
        filePath: file.filePath,
        reason,
      });
    }

    totalMins += parsed.totalMins;

    for (const [jobCode, mins] of Object.entries(parsed.jobTotals)) {
      jobTotals[jobCode] = (jobTotals[jobCode] || 0) + mins;
    }

    for (const [key, item] of Object.entries(parsed.catTotals)) {
      if (!catTotals[key]) {
        catTotals[key] = {
          jobCode: item.jobCode,
          category: item.category,
          mins: 0,
          count: 0,
        };
      }
      catTotals[key].mins += item.mins;
      catTotals[key].count += item.count;
    }

    if (parsed.totalMins > 0 && parsed.lastLogTime !== null) {
      workedDays += 1;
      dailySummaries.push({
        fileName: file.fileName,
        filePath: file.filePath,
        mins: parsed.totalMins,
        startTime: padTime(parsed.rawLogs[0].time),
        lastTime: padTime(parsed.lastLogTime),
        jobTotals: parsed.jobTotals,
        catTotals: parsed.catTotals,
      });
    }
  }

  const avgMins = workedDays > 0 ? Math.round(totalMins / workedDays) : 0;

  return {
    targetMonth,
    fileCount: sortedFiles.length,
    workedDays,
    totalMins,
    avgMins,
    jobTotals,
    catTotals,
    dailySummaries,
    errorNotes,
  };
}

export function buildAttendanceJson(
  records: AttendanceRecord[],
): AttendanceJsonItem[] {
  return records.map(({ jobCode, start, end, category, comment }) => ({
    jobCode,
    start,
    end,
    category,
    comment,
  }));
}
