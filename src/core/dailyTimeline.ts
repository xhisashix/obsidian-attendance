import { DETAIL_REGEX } from "./parser";
import type { DailyParseResult } from "./types";

export interface TimelineWorkSegment {
  type: "work";
  start: string;
  end: string;
  startMins: number;
  endMins: number;
  mins: number;
  jobCode: string;
  category: string;
  comment: string;
}

export interface TimelineBreakSegment {
  type: "break";
  start: string;
  end: string;
  startMins: number;
  endMins: number;
  mins: number;
}

export type TimelineSegment = TimelineWorkSegment | TimelineBreakSegment;

export type DailyStatus = "empty" | "working" | "finished" | "recorded";

export interface TimelineTick {
  mins: number;
  label: string;
  leftPct: number;
}

export interface DailyTimelineModel {
  status: DailyStatus;
  segments: TimelineSegment[];
  breakMins: number;
  startTime: string | null;
  endTime: string | null;
  axisStartMins: number;
  axisEndMins: number;
  ticks: TimelineTick[];
  targetMins: number;
  targetProgressPct: number;
  targetDiffMins: number;
}

const WEEKDAYS_JA = ["日", "月", "火", "水", "木", "金", "土"];

export function padTime(timeStr: string): string {
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return timeStr;
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

export function formatMinutesAsClock(totalMins: number): string {
  const safeMins = Math.max(0, Math.round(totalMins));
  const h = Math.floor(safeMins / 60);
  const m = safeMins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function buildDailyTimeline(
  parsed: DailyParseResult,
  options?: { isToday?: boolean; targetMins?: number },
): DailyTimelineModel {
  const targetMins =
    options?.targetMins && options.targetMins > 0 ? options.targetMins : 480;
  const targetProgressPct = Math.min(
    100,
    Math.round((parsed.totalMins / targetMins) * 100),
  );
  const targetDiffMins = parsed.totalMins - targetMins;

  const { rawLogs } = parsed;
  if (rawLogs.length === 0) {
    return {
      status: "empty",
      segments: [],
      breakMins: 0,
      startTime: null,
      endTime: null,
      axisStartMins: 540,
      axisEndMins: 1080,
      ticks: [],
      targetMins,
      targetProgressPct,
      targetDiffMins,
    };
  }

  const lastLog = rawLogs[rawLogs.length - 1];
  let status: DailyStatus;
  if (lastLog.text.startsWith("[終了]")) {
    status = "finished";
  } else if (options?.isToday) {
    status = "working";
  } else {
    status = "recorded";
  }

  const segments: TimelineSegment[] = [];
  let breakMins = 0;

  for (let i = 1; i < rawLogs.length; i++) {
    const prev = rawLogs[i - 1];
    const current = rawLogs[i];
    const duration = current.mins - prev.mins;
    if (duration <= 0) continue;

    if (prev.text.startsWith("[終了]")) continue;

    if (current.text.startsWith("[休憩]")) {
      segments.push({
        type: "break",
        start: padTime(prev.time),
        end: padTime(current.time),
        startMins: prev.mins,
        endMins: current.mins,
        mins: duration,
      });
      breakMins += duration;
      continue;
    }

    if (current.text.startsWith("[開始]")) continue;

    const detailMatch = current.text.match(DETAIL_REGEX);
    if (detailMatch) {
      segments.push({
        type: "work",
        start: padTime(prev.time),
        end: padTime(current.time),
        startMins: prev.mins,
        endMins: current.mins,
        mins: duration,
        jobCode: detailMatch[1].trim(),
        category: detailMatch[2].trim(),
        comment: detailMatch[3].trim(),
      });
    }
  }

  const minMins = rawLogs[0].mins;
  const maxMins = lastLog.mins;
  const axisStartMins = Math.floor(minMins / 60) * 60;
  const axisEndMins = Math.max(axisStartMins + 60, Math.ceil(maxMins / 60) * 60);
  const axisSpan = axisEndMins - axisStartMins;
  const stepMins = axisSpan <= 720 ? 60 : 120;

  const ticks: TimelineTick[] = [];
  for (let m = axisStartMins; m <= axisEndMins; m += stepMins) {
    ticks.push({
      mins: m,
      label: formatMinutesAsClock(m),
      leftPct: ((m - axisStartMins) / axisSpan) * 100,
    });
  }
  if (ticks[ticks.length - 1]?.mins !== axisEndMins) {
    ticks.push({
      mins: axisEndMins,
      label: formatMinutesAsClock(axisEndMins),
      leftPct: 100,
    });
  }

  return {
    status,
    segments,
    breakMins,
    startTime: padTime(rawLogs[0].time),
    endTime: padTime(lastLog.time),
    axisStartMins,
    axisEndMins,
    ticks,
    targetMins,
    targetProgressPct,
    targetDiffMins,
  };
}

export function formatShortJobLabel(fullLabel: string): string {
  const trimmed = fullLabel.trim();
  const match = trimmed.match(/^(?:([^\w\s]+)\s+)?[A-Za-z0-9_-]+\s*[:：]\s*(.+)$/);
  if (!match) return trimmed;
  const prefix = match[1]?.trim();
  const name = match[2].trim();
  return prefix ? `${prefix} ${name}` : name;
}

export function formatDateWithWeekday(basename: string): string {
  const match = basename.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return basename;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return basename;
  }
  return `${basename}（${WEEKDAYS_JA[date.getDay()]}）`;
}
