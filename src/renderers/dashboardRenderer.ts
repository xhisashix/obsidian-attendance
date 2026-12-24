import { App, moment as obsidianMoment } from "obsidian";
const callMoment = obsidianMoment as unknown as () => import("moment").Moment;
import { formatHM, formatHours, shiftMonth } from "../core/parser";
import type { JobMasterMap, MonthlyAggregateResult } from "../core/types";

export interface DashboardRenderOptions {
  showToolbar?: boolean;
  onMonthChange?: (newMonth: string) => void;
  onRefresh?: () => void;
}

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

function createFileLink(
  parent: HTMLElement,
  app: App,
  fileName: string,
  filePath: string,
): HTMLAnchorElement {
  const link = parent.createEl("a", {
    text: fileName,
    cls: "internal-link attendance-file-link",
  });
  link.href = filePath;
  link.addEventListener("click", (evt) => {
    evt.preventDefault();
    void app.workspace.openLinkText(filePath, "", false);
  });
  return link;
}

export function renderMonthlyDashboard(
  container: HTMLElement,
  app: App,
  result: MonthlyAggregateResult,
  jobMasterMap: JobMasterMap,
  folder: string,
  options: DashboardRenderOptions = {},
): void {
  container.empty();
  container.addClass("attendance-dashboard");

  // ツールバー（専用タブ等で月切替UIを表示）
  if (options.showToolbar) {
    const toolbar = container.createEl("div", {
      cls: "attendance-dashboard-toolbar",
    });

    const navGroup = toolbar.createEl("div", { cls: "attendance-nav-group" });
    const prevBtn = navGroup.createEl("button", { text: "◀ 前月" });
    prevBtn.addEventListener("click", () => {
      options.onMonthChange?.(shiftMonth(result.targetMonth, -1));
    });

    navGroup.createEl("span", {
      text: result.targetMonth,
      cls: "attendance-month-label",
    });

    const thisMonthBtn = navGroup.createEl("button", { text: "今月" });
    thisMonthBtn.addEventListener("click", () => {
      options.onMonthChange?.(callMoment().format("YYYY-MM"));
    });

    const nextBtn = navGroup.createEl("button", { text: "翌月 ▶" });
    nextBtn.addEventListener("click", () => {
      options.onMonthChange?.(shiftMonth(result.targetMonth, 1));
    });

    const refreshBtn = toolbar.createEl("button", { text: "🔄 更新" });
    refreshBtn.addEventListener("click", () => {
      options.onRefresh?.();
    });
  }

  // デイリーノートが存在しない場合
  if (result.fileCount === 0) {
    const folderLabel = folder.trim() || "Vault ルート";
    container.createEl("p", {
      text: `📭 対象月 ${result.targetMonth} の勤怠ログが見つかりませんでした。${folderLabel} 配下に ${result.targetMonth} から始まるノートがあるか確認してください。`,
      cls: "attendance-empty",
    });
    return;
  }

  // 1. サマリーパネル
  const summaryBox = container.createEl("div", {
    cls: "attendance-summary-box",
  });
  summaryBox.createEl("h4", {
    text: `📊 ${result.targetMonth} 稼働サマリー`,
    cls: "attendance-summary-title",
  });

  const statsEl = summaryBox.createEl("div", {
    cls: "attendance-summary-stats",
  });
  const addStat = (label: string, value: string) => {
    const stat = statsEl.createEl("span", { cls: "attendance-stat-item" });
    stat.createEl("strong", { text: `${label}: ` });
    stat.appendText(value);
  };
  addStat("🗓️ 稼働日数", `${result.workedDays}日`);
  addStat(
    "⏱️ 合計稼働",
    `${formatHours(result.totalMins)} (${formatHM(result.totalMins)})`,
  );
  addStat("📈 1日平均", formatHM(result.avgMins));

  if (result.errorNotes.length > 0) {
    const warnEl = summaryBox.createEl("div", {
      cls: "attendance-summary-warning",
    });
    warnEl.createEl("strong", { text: "⚠️ 要確認ノート: " });
    result.errorNotes.forEach((err, index) => {
      if (index > 0) warnEl.appendText(", ");
      createFileLink(warnEl, app, err.fileName, err.filePath);
      warnEl.appendText(` (${err.reason})`);
    });
  }

  // 2. JOB別 稼働集計テーブル（CSSプログレスバー付き）
  container.createEl("h3", {
    text: "📁 JOB別 稼働集計",
    cls: "attendance-section-heading",
  });
  const jobEntries = Object.entries(result.jobTotals).sort(
    (a, b) => b[1] - a[1],
  );
  const jobTbody = createTable(container, [
    "JOB",
    "合計時間",
    "割合",
    "比率グラフ",
  ]);
  for (const [code, mins] of jobEntries) {
    const ratioNum = result.totalMins > 0 ? (mins / result.totalMins) * 100 : 0;
    const ratioStr = ratioNum.toFixed(1);
    const tr = jobTbody.createEl("tr");
    tr.createEl("td", { text: jobMasterMap[code] || code });
    const timeTd = tr.createEl("td");
    timeTd.createEl("strong", { text: formatHours(mins) });
    timeTd.appendText(` (${formatHM(mins)})`);
    tr.createEl("td", { text: `${ratioStr}%` });

    const barTd = tr.createEl("td", { cls: "attendance-bar-cell" });
    const barTrack = barTd.createEl("div", { cls: "attendance-bar-track" });
    const barFill = barTrack.createEl("div", { cls: "attendance-bar-fill" });
    barFill.style.width = `${Math.min(100, Math.max(0, ratioNum))}%`;
  }

  // 3. JOB × カテゴリ別 内訳テーブル
  container.createEl("h3", {
    text: "🏷️ JOB × カテゴリ別 内訳",
    cls: "attendance-section-heading",
  });
  const catEntries = Object.values(result.catTotals).sort(
    (a, b) => a.jobCode.localeCompare(b.jobCode) || b.mins - a.mins,
  );
  const catTbody = createTable(container, [
    "JOB",
    "カテゴリ",
    "合計時間",
    "タスク数",
    "JOB内比率",
  ]);
  for (const item of catEntries) {
    const jobTotal = result.jobTotals[item.jobCode] || 1;
    const inJobRatio = ((item.mins / jobTotal) * 100).toFixed(1);
    const tr = catTbody.createEl("tr");
    tr.createEl("td", { text: jobMasterMap[item.jobCode] || item.jobCode });
    tr.createEl("td", { text: item.category });
    const timeTd = tr.createEl("td");
    timeTd.createEl("strong", { text: formatHours(item.mins) });
    timeTd.appendText(` (${formatHM(item.mins)})`);
    tr.createEl("td", { text: `${item.count} 回` });
    tr.createEl("td", { text: `${inJobRatio}%` });
  }

  // 4. 日別ログ一覧テーブル
  container.createEl("h3", {
    text: "📅 日別ログ一覧",
    cls: "attendance-section-heading",
  });
  const dayTbody = createTable(container, [
    "日付",
    "稼働時間",
    "JOB × カテゴリ別 内訳",
    "最終記録時刻",
  ]);
  for (const day of result.dailySummaries) {
    const tr = dayTbody.createEl("tr");
    const dateTd = tr.createEl("td");
    createFileLink(dateTd, app, day.fileName, day.filePath);
    tr.createEl("td", {
      text: `${formatHours(day.mins)} (${formatHM(day.mins)})`,
    });

    const breakdownTd = tr.createEl("td", { cls: "attendance-breakdown-cell" });
    const sortedCats = Object.values(day.catTotals).sort(
      (a, b) => a.jobCode.localeCompare(b.jobCode) || b.mins - a.mins,
    );
    sortedCats.forEach((item, index) => {
      if (index > 0) breakdownTd.createEl("br");
      const jobName = jobMasterMap[item.jobCode] || item.jobCode;
      breakdownTd.appendText(`${jobName} [${item.category}] `);
      breakdownTd.createEl("strong", { text: formatHours(item.mins) });
      breakdownTd.appendText(` (${formatHM(item.mins)})`);
    });

    tr.createEl("td", { text: day.lastTime });
  }
}
