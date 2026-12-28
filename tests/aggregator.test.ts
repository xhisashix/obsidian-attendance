import { describe, expect, it } from "vitest";
import { aggregateMonthly, buildAttendanceJson } from "../src/core/aggregator";
import { parseDailyLogs } from "../src/core/parser";

describe("aggregateMonthly", () => {
  it("aggregates multiple daily notes and collects errors", () => {
    const files = [
      {
        fileName: "2026-12-02",
        filePath: "diary/2026-12-02.md",
        content: [
          "## 勤怠ログ",
          "- 10:00 [PRJ-001] [開発] 始業抜けテスト",
          "- 12:00 [PRJ-001] [開発] 実装",
        ].join("\n"),
      },
      {
        fileName: "2026-12-01",
        filePath: "diary/2026-12-01.md",
        content: [
          "## 勤怠ログ",
          "- 9:00 [開始]",
          "- 11:00 [PRJ-001] [設計] 設計作業",
          "- 12:00 [PRJ-002] [調査] 技術調査",
          "- 13:00 [休憩]",
          "- 15:00 [PRJ-001] [設計] 設計レビュー",
        ].join("\n"),
      },
      {
        fileName: "2026-12-03",
        filePath: "diary/2026-12-03.md",
        content: "# 休み\n特にログなし",
      },
    ];

    const result = aggregateMonthly(files, "2026-12", "## 勤怠ログ");

    expect(result.targetMonth).toBe("2026-12");
    expect(result.fileCount).toBe(3);
    expect(result.workedDays).toBe(2);
    expect(result.totalMins).toBe(420); // 120 + (120 + 60 + 120)
    expect(result.avgMins).toBe(210);
    expect(result.jobTotals).toEqual({
      "PRJ-001": 360,
      "PRJ-002": 60,
    });
    expect(result.catTotals["PRJ-001__設計"]).toEqual({
      jobCode: "PRJ-001",
      category: "設計",
      mins: 240,
      count: 2,
    });
    expect(result.catTotals["PRJ-001__開発"]).toEqual({
      jobCode: "PRJ-001",
      category: "開発",
      mins: 120,
      count: 1,
    });
    expect(result.dailySummaries.map((d) => d.fileName)).toEqual([
      "2026-12-01",
      "2026-12-02",
    ]);
    expect(result.dailySummaries[0].startTime).toBe("09:00");
    expect(result.dailySummaries[0].lastTime).toBe("15:00");
    expect(result.dailySummaries[0].jobTotals).toEqual({
      "PRJ-001": 240,
      "PRJ-002": 60,
    });
    expect(result.dailySummaries[1].startTime).toBe("10:00");
    expect(result.dailySummaries[1].lastTime).toBe("12:00");
    expect(result.dailySummaries[1].jobTotals).toEqual({
      "PRJ-001": 120,
    });
    expect(result.errorNotes).toEqual([
      {
        fileName: "2026-12-02",
        filePath: "diary/2026-12-02.md",
        reason: "始業 `[開始]` 抜け",
      },
    ]);
  });
});

describe("buildAttendanceJson", () => {
  it("produces the exact legacy JSON schema", () => {
    const parsed = parseDailyLogs(
      [
        "## 勤怠ログ",
        "- 09:00 [開始]",
        "- 10:30 [PRJ-001] [設計] API仕様書",
      ].join("\n"),
      { targetHeading: "## 勤怠ログ" },
    );

    expect(buildAttendanceJson(parsed.records)).toEqual([
      {
        jobCode: "PRJ-001",
        start: "09:00",
        end: "10:30",
        category: "設計",
        comment: "API仕様書",
      },
    ]);
  });
});
