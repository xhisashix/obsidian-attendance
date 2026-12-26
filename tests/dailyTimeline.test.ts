import { describe, expect, it } from "vitest";
import {
  buildDailyTimeline,
  formatDateWithWeekday,
  formatMinutesAsClock,
  formatShortJobLabel,
  padTime,
} from "../src/core/dailyTimeline";
import { parseDailyLogs } from "../src/core/parser";

describe("dailyTimeline helpers", () => {
  it("pads single-digit hours cleanly", () => {
    expect(padTime("9:05")).toBe("09:05");
    expect(padTime("18:30")).toBe("18:30");
    expect(padTime("invalid")).toBe("invalid");
  });

  it("formats minutes as HH:mm clock strings safely", () => {
    expect(formatMinutesAsClock(0)).toBe("00:00");
    expect(formatMinutesAsClock(30)).toBe("00:30");
    expect(formatMinutesAsClock(60)).toBe("01:00");
    expect(formatMinutesAsClock(90)).toBe("01:30");
    expect(formatMinutesAsClock(600)).toBe("10:00");
    expect(formatMinutesAsClock(-10)).toBe("00:00");
  });

  it("formats short job labels with or without emoji and colon", () => {
    expect(formatShortJobLabel("💻 PRJ-001: 基幹システム改修")).toBe(
      "💻 基幹システム改修",
    );
    expect(formatShortJobLabel("PRJ-001: 基幹システム改修")).toBe(
      "基幹システム改修",
    );
    expect(formatShortJobLabel("OPS-210：運用保守")).toBe("運用保守");
    expect(formatShortJobLabel("社内改善")).toBe("社内改善");
  });

  it("formats YYYY-MM-DD basenames with Japanese weekday", () => {
    expect(formatDateWithWeekday("2026-12-25")).toBe("2026-12-25（金）");
    expect(formatDateWithWeekday("2026-12-26")).toBe("2026-12-26（土）");
    expect(formatDateWithWeekday("2026-02-30")).toBe("2026-02-30");
    expect(formatDateWithWeekday("meeting-notes")).toBe("meeting-notes");
  });
});

describe("buildDailyTimeline", () => {
  it("builds work and break segments with KPI progress for a finished day", () => {
    const content = [
      "## 勤怠ログ",
      "- 9:00 [開始]",
      "- 10:30 [PRJ-001] [設計] API仕様書作成",
      "- 12:00 [PRJ-001] [開発] 実装",
      "- 13:00 [休憩]",
      "- 16:00 [PRJ-001] [レビュー] PR確認",
      "- 18:00 [OPS-210] [調査] 証明書手順調査",
      "- 18:00 [終了]",
    ].join("\n");

    const parsed = parseDailyLogs(content, { targetHeading: "## 勤怠ログ" });
    const model = buildDailyTimeline(parsed, { isToday: true, targetMins: 480 });

    expect(model.status).toBe("finished");
    expect(model.startTime).toBe("09:00");
    expect(model.endTime).toBe("18:00");
    expect(model.breakMins).toBe(60);
    expect(model.axisStartMins).toBe(540); // 09:00
    expect(model.axisEndMins).toBe(1080); // 18:00
    expect(model.targetProgressPct).toBe(100);
    expect(model.targetDiffMins).toBe(0);
    expect(model.ticks.length).toBe(10); // 09:00..18:00 hourly
    expect(model.segments).toEqual([
      {
        type: "work",
        start: "09:00",
        end: "10:30",
        startMins: 540,
        endMins: 630,
        mins: 90,
        jobCode: "PRJ-001",
        category: "設計",
        comment: "API仕様書作成",
      },
      {
        type: "work",
        start: "10:30",
        end: "12:00",
        startMins: 630,
        endMins: 720,
        mins: 90,
        jobCode: "PRJ-001",
        category: "開発",
        comment: "実装",
      },
      {
        type: "break",
        start: "12:00",
        end: "13:00",
        startMins: 720,
        endMins: 780,
        mins: 60,
      },
      {
        type: "work",
        start: "13:00",
        end: "16:00",
        startMins: 780,
        endMins: 960,
        mins: 180,
        jobCode: "PRJ-001",
        category: "レビュー",
        comment: "PR確認",
      },
      {
        type: "work",
        start: "16:00",
        end: "18:00",
        startMins: 960,
        endMins: 1080,
        mins: 120,
        jobCode: "OPS-210",
        category: "調査",
        comment: "証明書手順調査",
      },
    ]);
  });

  it("distinguishes empty, working, and recorded statuses", () => {
    const emptyParsed = parseDailyLogs("## 勤怠ログ", {
      targetHeading: "## 勤怠ログ",
    });
    expect(buildDailyTimeline(emptyParsed, { isToday: true }).status).toBe(
      "empty",
    );

    const openParsed = parseDailyLogs(
      ["## 勤怠ログ", "- 9:00 [開始]"].join("\n"),
      { targetHeading: "## 勤怠ログ" },
    );
    const working = buildDailyTimeline(openParsed, { isToday: true });
    expect(working.status).toBe("working");
    expect(working.startTime).toBe("09:00");
    expect(working.segments).toEqual([]);
    expect(working.axisEndMins - working.axisStartMins).toBe(60);

    const recorded = buildDailyTimeline(openParsed, { isToday: false });
    expect(recorded.status).toBe("recorded");
  });

  it("switches ticks to 2-hour intervals when span exceeds 12 hours", () => {
    const content = [
      "## 勤怠ログ",
      "- 08:00 [開始]",
      "- 21:30 [PRJ-001] [開発] 長時間作業",
    ].join("\n");
    const parsed = parseDailyLogs(content, { targetHeading: "## 勤怠ログ" });
    const model = buildDailyTimeline(parsed);

    expect(model.axisStartMins).toBe(480); // 08:00
    expect(model.axisEndMins).toBe(1320); // 22:00 (14h span)
    expect(model.ticks.map((t) => t.label)).toEqual([
      "08:00",
      "10:00",
      "12:00",
      "14:00",
      "16:00",
      "18:00",
      "20:00",
      "22:00",
    ]);
  });
});
