import { Notice } from "obsidian";
import { buildAttendanceJson } from "../core/aggregator";
import { formatHM, formatHours, parseDailyLogs } from "../core/parser";
import type { JobMasterMap } from "../core/types";

function createTable(
  container: HTMLElement,
  headers: string[],
  cls = "attendance-table",
): HTMLTableSectionElement {
  const table = container.createEl("table", { cls });
  const thead = table.createEl("thead");
  const headRow = thead.createEl("tr");
  for (const h of headers) {
    headRow.createEl("th", { text: h });
  }
  return table.createEl("tbody");
}

export function renderDailyAttendance(
  container: HTMLElement,
  content: string,
  jobMasterMap: JobMasterMap,
  targetHeading: string,
): void {
  container.empty();
  container.addClass("attendance-daily");

  const parsed = parseDailyLogs(content, {
    targetHeading,
    fallbackToFullContent: true,
  });

  // 1. サマリー表示
  if (parsed.lastLogTime !== null) {
    const summaryEl = container.createEl("div", {
      cls: "attendance-daily-summary",
    });
    summaryEl.createEl("span", {
      text: `🕒 最終記録終了時刻: ${parsed.lastLogTime}`,
    });
    summaryEl.createEl("span", { text: " ｜ ", cls: "attendance-sep" });
    summaryEl.createEl("strong", {
      text: `⏱️ 合計稼働: ${formatHours(parsed.totalMins)} (${formatHM(parsed.totalMins)})`,
    });
  } else {
    container.createEl("p", {
      text: "📭 勤怠ログがまだ記録されていません。",
      cls: "attendance-empty",
    });
    return;
  }

  if (parsed.errors.length > 0) {
    const warnEl = container.createEl("div", {
      cls: "attendance-warning",
    });
    warnEl.setText(`⚠️ 要確認: ${parsed.errors.join(", ")}`);
  }

  // 2. 時系列の明細テーブル
  const detailTbody = createTable(container, [
    "開始",
    "終了",
    "稼働時間",
    "JOBコード",
    "カテゴリ",
    "補足コメント",
  ]);
  for (const r of parsed.records) {
    const tr = detailTbody.createEl("tr");
    tr.createEl("td", { text: r.start });
    tr.createEl("td", { text: r.end });
    tr.createEl("td", { text: `${formatHours(r.mins)} (${formatHM(r.mins)})` });
    tr.createEl("td", { text: r.jobCode });
    tr.createEl("td", { text: r.category });
    tr.createEl("td", { text: r.comment });
  }

  // 3. JOB別 合計時間テーブル
  const jobEntries = Object.entries(parsed.jobTotals).sort(
    (a, b) => b[1] - a[1],
  );
  if (jobEntries.length > 0) {
    container.createEl("h4", {
      text: "📁 JOB別 合計時間",
      cls: "attendance-section-heading",
    });
    const jobTbody = createTable(container, ["JOB", "合計時間", "日内比率"]);
    for (const [jobCode, mins] of jobEntries) {
      const dayRatio =
        parsed.totalMins > 0
          ? ((mins / parsed.totalMins) * 100).toFixed(1)
          : "0.0";
      const tr = jobTbody.createEl("tr");
      tr.createEl("td", { text: jobMasterMap[jobCode] || jobCode });
      const timeTd = tr.createEl("td");
      timeTd.createEl("strong", { text: formatHours(mins) });
      timeTd.appendText(` (${formatHM(mins)})`);
      tr.createEl("td", { text: `${dayRatio}%` });
    }
  }

  // 4. JOB × カテゴリ別 日次集計テーブル
  const catEntries = Object.values(parsed.catTotals).sort(
    (a, b) => a.jobCode.localeCompare(b.jobCode) || b.mins - a.mins,
  );
  if (catEntries.length > 0) {
    container.createEl("h4", {
      text: "🏷️ JOB × カテゴリ別 稼働内訳",
      cls: "attendance-section-heading",
    });
    const catTbody = createTable(container, [
      "JOB",
      "カテゴリ",
      "合計時間",
      "タスク数",
      "JOB内比率",
      "日内比率",
    ]);
    for (const item of catEntries) {
      const jobTotal = parsed.jobTotals[item.jobCode] || 1;
      const inJobRatio = ((item.mins / jobTotal) * 100).toFixed(1);
      const dayRatio =
        parsed.totalMins > 0
          ? ((item.mins / parsed.totalMins) * 100).toFixed(1)
          : "0.0";
      const tr = catTbody.createEl("tr");
      tr.createEl("td", { text: jobMasterMap[item.jobCode] || item.jobCode });
      tr.createEl("td", { text: item.category });
      const timeTd = tr.createEl("td");
      timeTd.createEl("strong", { text: formatHours(item.mins) });
      timeTd.appendText(` (${formatHM(item.mins)})`);
      tr.createEl("td", { text: `${item.count} 回` });
      tr.createEl("td", { text: `${inJobRatio}%` });
      tr.createEl("td", { text: `${dayRatio}%` });
    }
  }

  // 5. JSONコピーボタン
  const actionsEl = container.createEl("div", { cls: "attendance-actions" });
  const copyBtn = actionsEl.createEl("button", {
    text: "📋 勤怠JSONをコピー",
    cls: "attendance-copy-btn",
  });
  copyBtn.addEventListener("click", async () => {
    const payload = buildAttendanceJson(parsed.records);
    await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
    new Notice("勤怠データをクリップボードにコピーしました");
  });
}
