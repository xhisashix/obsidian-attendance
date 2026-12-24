import { describe, expect, it } from "vitest";
import {
  formatHM,
  formatHours,
  getLastLogTime,
  insertLogLine,
  normalizeMonth,
  parseDailyLogs,
  shiftMonth,
  toMinutes,
} from "../src/core/parser";

describe("parser utilities", () => {
  it("converts time strings and formats durations", () => {
    expect(toMinutes("9:05")).toBe(545);
    expect(toMinutes("18:30")).toBe(1110);
    expect(formatHours(90)).toBe("1.50 h");
    expect(formatHM(90)).toBe("1時間30分");
    expect(formatHM(120)).toBe("2時間");
    expect(formatHM(45)).toBe("45分");
  });

  it("normalizes and shifts months including year boundaries", () => {
    expect(normalizeMonth("2026-12")).toBe("2026-12");
    expect(normalizeMonth("2026-3-15")).toBe("2026-03");
    expect(normalizeMonth(new Date(2026, 0, 5))).toBe("2026-01");
    expect(normalizeMonth({ year: 2026, month: 7 })).toBe("2026-07");
    expect(normalizeMonth("2026-13")).toBeNull();
    expect(normalizeMonth("")).toBeNull();

    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-05", 2)).toBe("2026-07");
  });
});

describe("parseDailyLogs", () => {
  it("handles single-digit times, sorting, breaks, and end marker", () => {
    const content = [
      "# 2026-12-24",
      "## 勤怠ログ",
      "- 13:00 [休憩]",
      "- 9:00 [開始]",
      "- 12:00 [PRJ-001] [開発] 実装",
      "- 10:30 [PRJ-001] [設計] 仕様作成",
      "- 17:30 [PRJ-001] [レビュー] PR確認",
      "- 18:00 [終了]",
      "## メモ",
      "- 20:00 [IGNORE] [メモ] 別セクション",
    ].join("\n");

    const result = parseDailyLogs(content, { targetHeading: "## 勤怠ログ" });

    expect(result.errors).toEqual([]);
    expect(result.lastLogTime).toBe("18:00");
    expect(result.records).toEqual([
      {
        jobCode: "PRJ-001",
        category: "設計",
        start: "9:00",
        end: "10:30",
        mins: 90,
        comment: "仕様作成",
      },
      {
        jobCode: "PRJ-001",
        category: "開発",
        start: "10:30",
        end: "12:00",
        mins: 90,
        comment: "実装",
      },
      {
        jobCode: "PRJ-001",
        category: "レビュー",
        start: "13:00",
        end: "17:30",
        mins: 270,
        comment: "PR確認",
      },
    ]);
    expect(result.totalMins).toBe(450);
    expect(result.jobTotals["PRJ-001"]).toBe(450);
    expect(result.catTotals["PRJ-001__設計"]).toEqual({
      jobCode: "PRJ-001",
      category: "設計",
      mins: 90,
      count: 1,
    });
  });

  it("detects missing start marker and syntax errors", () => {
    const content = [
      "## 勤怠ログ",
      "- 10:00 [PRJ-001] [開発] 開始抜け",
      "- 11:00 おかしな行",
      "- 11:00 [PRJ-001] [開発] 0分タスク",
      "- 12:00 [終了]",
    ].join("\n");

    const result = parseDailyLogs(content, { targetHeading: "## 勤怠ログ" });

    expect(result.errors).toContain("始業 `[開始]` 抜け");
    expect(result.errors).toContain("記法エラー: `おかしな行`");
    expect(result.records).toEqual([]);
    expect(result.totalMins).toBe(0);
  });

  it("skips segments immediately following [終了]", () => {
    const content = [
      "## 勤怠ログ",
      "- 09:00 [開始]",
      "- 12:00 [終了]",
      "- 13:00 [PRJ-001] [開発] 不正区間",
    ].join("\n");

    const result = parseDailyLogs(content, { targetHeading: "## 勤怠ログ" });
    expect(result.records).toEqual([]);
    expect(result.totalMins).toBe(0);
  });

  it("falls back to full content only when requested", () => {
    const content = [
      "- 9:00 [開始]",
      "- 10:00 [PRJ-002] [調査] 調査タスク",
    ].join("\n");

    expect(
      parseDailyLogs(content, {
        targetHeading: "## 勤怠ログ",
        fallbackToFullContent: false,
      }).rawLogs.length,
    ).toBe(0);

    expect(
      parseDailyLogs(content, {
        targetHeading: "## 勤怠ログ",
        fallbackToFullContent: true,
      }).totalMins,
    ).toBe(60);
  });
});

describe("getLastLogTime & insertLogLine", () => {
  it("gets the last log time including single-digit hours", () => {
    const content = ["## 勤怠ログ", "- 9:00 [開始]", "- 9:45 [PRJ-001] [調査]"].join(
      "\n",
    );
    expect(getLastLogTime(content, "## 勤怠ログ")).toBe("9:45");
    expect(getLastLogTime("# empty", "## 勤怠ログ")).toBeNull();
  });

  it("inserts a line inside an existing section before next heading", () => {
    const content = [
      "## 勤怠ログ",
      "- 09:00 [開始]",
      "",
      "### 勤怠集計",
      "```attendance",
      "```",
    ].join("\n");

    const updated = insertLogLine(
      content,
      "## 勤怠ログ",
      "- 10:00 [PRJ-001] [設計] 打合せ",
    );
    expect(updated).toBe(
      [
        "## 勤怠ログ",
        "- 09:00 [開始]",
        "- 10:00 [PRJ-001] [設計] 打合せ",
        "",
        "### 勤怠集計",
        "```attendance",
        "```",
      ].join("\n"),
    );
  });

  it("appends heading when missing", () => {
    const updated = insertLogLine(
      "# Daily Note",
      "## 勤怠ログ",
      "- 09:00 [開始]",
    );
    expect(updated).toBe("# Daily Note\n\n## 勤怠ログ\n- 09:00 [開始]\n");
  });
});
