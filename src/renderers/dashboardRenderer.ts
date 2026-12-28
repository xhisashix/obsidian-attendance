import { App, Notice, moment as obsidianMoment } from "obsidian";
const callMoment = obsidianMoment as unknown as () => import("moment").Moment;
import {
  formatDateWithWeekday,
  formatMinutesAsClock,
  formatShortJobLabel,
} from "../core/dailyTimeline";
import { formatHM, formatHours, shiftMonth } from "../core/parser";
import type { JobMasterMap, MonthlyAggregateResult } from "../core/types";

export type DashboardSubTab = "jobs" | "days" | "errors";

export interface DashboardUIState {
  subTab: DashboardSubTab;
  expandedJobs: Record<string, boolean>;
  sortDesc: boolean;
  jobFilter: string; // "all" or jobCode
}

export interface DashboardRenderOptions {
  showToolbar?: boolean;
  dailyTargetMins?: number;
  uiState?: DashboardUIState;
  onMonthChange?: (newMonth: string) => void;
  onRefresh?: () => void;
}

const JOB_COLOR_COUNT = 6;

export function createDefaultDashboardUIState(): DashboardUIState {
  return {
    subTab: "jobs",
    expandedJobs: {},
    sortDesc: true,
    jobFilter: "all",
  };
}

function createFileLink(
  parent: HTMLElement,
  app: App,
  label: string,
  filePath: string,
  cls = "internal-link attendance-file-link",
): HTMLAnchorElement {
  const link = parent.createEl("a", { text: label, cls });
  link.href = filePath;
  link.addEventListener("click", (evt) => {
    evt.preventDefault();
    void app.workspace.openLinkText(filePath, "", false);
  });
  return link;
}

function createCopyClockButton(
  parent: HTMLElement,
  mins: number,
  noticeLabel: string,
  cls = "attendance-dash-copy-btn",
): HTMLButtonElement {
  const clockValue = formatMinutesAsClock(mins);
  const btn = parent.createEl("button", {
    text: `📋 ${clockValue}`,
    cls,
    attr: {
      type: "button",
      title: `${clockValue} をコピー`,
      "aria-label": `${noticeLabel} の稼働時間 ${clockValue} をコピー`,
    },
  });
  let resetTimer: number | null = null;
  btn.addEventListener("click", async (evt) => {
    evt.stopPropagation();
    await navigator.clipboard.writeText(clockValue);
    btn.setText(`✓ ${clockValue}`);
    btn.addClass("is-copied");
    if (resetTimer !== null) window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => {
      resetTimer = null;
      btn.setText(`📋 ${clockValue}`);
      btn.removeClass("is-copied");
    }, 1200);
    new Notice(`📋 稼働時間「${clockValue}」をコピーしました（${noticeLabel}）`);
  });
  return btn;
}

export function renderMonthlyDashboard(
  container: HTMLElement,
  app: App,
  result: MonthlyAggregateResult,
  jobMasterMap: JobMasterMap,
  folder: string,
  options: DashboardRenderOptions = {},
): void {
  const state: DashboardUIState = options.uiState ?? createDefaultDashboardUIState();
  const dailyTargetMins =
    options.dailyTargetMins && options.dailyTargetMins > 0
      ? options.dailyTargetMins
      : 480;

  // JOBコード別の決定的なカラークラス割当（稼働時間降順）
  const jobEntries = Object.entries(result.jobTotals).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  const jobColorMap = new Map<string, string>();
  jobEntries.forEach(([code], idx) => {
    jobColorMap.set(code, `attendance-job-c${idx % JOB_COLOR_COUNT}`);
  });
  const getJobColorClass = (code: string): string =>
    jobColorMap.get(code) ?? "attendance-job-c0";
  const getFullJobLabel = (code: string): string => jobMasterMap[code] || code;
  const getShortJobLabel = (code: string): string =>
    formatShortJobLabel(getFullJobLabel(code));

  // 初回はすべてのJOBを展開（「すべて閉じる」押下後は全キーが false になるため保持される）
  if (Object.keys(state.expandedJobs).length === 0 && jobEntries.length > 0) {
    for (const [code] of jobEntries) {
      state.expandedJobs[code] = true;
    }
  }

  // JOBごとの稼働日数を集計
  const jobWorkedDays = new Map<string, number>();
  for (const day of result.dailySummaries) {
    for (const [code, mins] of Object.entries(day.jobTotals)) {
      if (mins > 0) {
        jobWorkedDays.set(code, (jobWorkedDays.get(code) ?? 0) + 1);
      }
    }
  }

  // エラー該当日パス集合
  const errorFilePaths = new Set(result.errorNotes.map((e) => e.filePath));

  // フィルタ中JOBが存在しない場合は "all" へ戻す
  if (
    state.jobFilter !== "all" &&
    result.jobTotals[state.jobFilter] === undefined
  ) {
    state.jobFilter = "all";
  }

  const renderContent = (): void => {
    container.empty();
    container.addClass("attendance-dashboard");

    // 1. ツールバー
    if (options.showToolbar) {
      const toolbar = container.createDiv({
        cls: "attendance-dashboard-toolbar",
      });
      const navGroup = toolbar.createDiv({ cls: "attendance-nav-group" });
      const prevBtn = navGroup.createEl("button", {
        text: "◀ 前月",
        cls: "attendance-btn",
        attr: { type: "button" },
      });
      prevBtn.addEventListener("click", () => {
        options.onMonthChange?.(shiftMonth(result.targetMonth, -1));
      });
      navGroup.createSpan({
        text: result.targetMonth,
        cls: "attendance-month-label",
      });
      const thisMonthBtn = navGroup.createEl("button", {
        text: "今月",
        cls: "attendance-btn",
        attr: { type: "button" },
      });
      thisMonthBtn.addEventListener("click", () => {
        options.onMonthChange?.(callMoment().format("YYYY-MM"));
      });
      const nextBtn = navGroup.createEl("button", {
        text: "翌月 ▶",
        cls: "attendance-btn",
        attr: { type: "button" },
      });
      nextBtn.addEventListener("click", () => {
        options.onMonthChange?.(shiftMonth(result.targetMonth, 1));
      });

      const refreshBtn = toolbar.createEl("button", {
        text: "🔄 更新",
        cls: "attendance-btn",
        attr: { type: "button" },
      });
      refreshBtn.addEventListener("click", () => {
        options.onRefresh?.();
      });
    }

    // 2. 空状態カード
    if (
      result.fileCount === 0 ||
      (result.workedDays === 0 && result.errorNotes.length === 0)
    ) {
      const folderLabel = folder.trim() || "Vault ルート";
      const emptyCard = container.createDiv({
        cls: "attendance-dash-empty-card",
      });
      emptyCard.createDiv({
        text: `📭 ${result.targetMonth} の勤怠ログが見つかりませんでした`,
        cls: "attendance-daily-empty-title",
      });
      emptyCard.createDiv({
        text: `${folderLabel} 配下に ${result.targetMonth} から始まるデイリーノートと勤怠ログがあるか確認してください。`,
        cls: "attendance-daily-empty-desc",
      });
      return;
    }

    // 3. KPIカード（4枚）
    const kpiGrid = container.createDiv({ cls: "attendance-kpi-grid" });

    // KPI 1: 月間合計稼働
    const monthTargetMins = result.workedDays * dailyTargetMins;
    const progressPct =
      monthTargetMins > 0
        ? Math.min(100, Math.round((result.totalMins / monthTargetMins) * 100))
        : 0;
    const diffMins = result.totalMins - monthTargetMins;
    const totalCard = kpiGrid.createDiv({ cls: "attendance-kpi-card" });
    totalCard.createDiv({ text: "月間合計稼働", cls: "attendance-kpi-label" });
    const totalValRow = totalCard.createDiv({ cls: "attendance-kpi-value-row" });
    totalValRow.createSpan({
      text: formatHours(result.totalMins),
      cls: "attendance-kpi-value",
    });
    totalValRow.createSpan({
      text: `(${formatHM(result.totalMins)})`,
      cls: "attendance-kpi-sub-inline",
    });
    const kpiTrack = totalCard.createDiv({
      cls: "attendance-kpi-progress-track",
    });
    const kpiFill = kpiTrack.createDiv({ cls: "attendance-kpi-progress-fill" });
    kpiFill.style.width = `${progressPct}%`;
    if (monthTargetMins > 0 && diffMins >= 0) {
      kpiFill.addClass("is-achieved");
    }
    const diffText =
      monthTargetMins === 0
        ? "稼働記録待ち"
        : diffMins === 0
          ? "基準ぴったり"
          : diffMins > 0
            ? `基準比 +${formatHM(diffMins)}`
            : `基準まで -${formatHM(-diffMins)}`;
    totalCard.createDiv({ text: diffText, cls: "attendance-kpi-sub" });

    // KPI 2: 稼働日数 / 1日平均
    const daysCard = kpiGrid.createDiv({ cls: "attendance-kpi-card" });
    daysCard.createDiv({
      text: "稼働日数 / 1日平均",
      cls: "attendance-kpi-label",
    });
    const daysRow = daysCard.createDiv({ cls: "attendance-kpi-value-row" });
    daysRow.createSpan({
      text: `${result.workedDays}日`,
      cls: "attendance-kpi-value",
    });
    daysRow.createSpan({
      text: `平均 ${formatHM(result.avgMins)}`,
      cls: "attendance-kpi-sub-inline",
    });
    daysCard.createDiv({
      text: `基準 ${(dailyTargetMins / 60).toFixed(2)} h/日`,
      cls: "attendance-kpi-sub",
    });

    // KPI 3: メイン案件
    const topCard = kpiGrid.createDiv({ cls: "attendance-kpi-card" });
    topCard.createDiv({ text: "メイン案件", cls: "attendance-kpi-label" });
    if (jobEntries.length > 0) {
      const [topCode, topMins] = jobEntries[0];
      const topPct =
        result.totalMins > 0
          ? Math.round((topMins / result.totalMins) * 100)
          : 0;
      const topRow = topCard.createDiv({ cls: "attendance-kpi-job-row" });
      topRow.createSpan({
        cls: `attendance-color-dot is-square ${getJobColorClass(topCode)}`,
      });
      topRow.createSpan({
        text: getShortJobLabel(topCode),
        cls: "attendance-kpi-job-name",
        attr: { title: getFullJobLabel(topCode) },
      });
      topCard.createDiv({
        text: `${formatHours(topMins)}（全体の ${topPct}%）`,
        cls: "attendance-kpi-sub",
      });
    } else {
      topCard.createDiv({ text: "—", cls: "attendance-kpi-value" });
      topCard.createDiv({ text: "作業記録なし", cls: "attendance-kpi-sub" });
    }

    // KPI 4: 要確認ノート
    const errorCard = kpiGrid.createDiv({ cls: "attendance-kpi-card" });
    errorCard.createDiv({ text: "要確認ノート", cls: "attendance-kpi-label" });
    const errCountEl = errorCard.createDiv({
      text: `${result.errorNotes.length} 件`,
      cls: "attendance-kpi-value",
    });
    errCountEl.addClass(
      result.errorNotes.length > 0 ? "is-warning-text" : "is-ok-text",
    );
    if (result.errorNotes.length > 0) {
      const jumpBtn = errorCard.createEl("button", {
        text: "⚠ 要確認タブを見る",
        cls: "attendance-dash-link-btn",
        attr: { type: "button" },
      });
      jumpBtn.addEventListener("click", () => {
        state.subTab = "errors";
        renderContent();
      });
    } else {
      errorCard.createDiv({
        text: "✓ すべて正常",
        cls: "attendance-kpi-sub is-ok",
      });
    }

    // 4. サブタブバー
    const subtabBar = container.createDiv({ cls: "attendance-dash-subtab-bar" });
    const subtabs = subtabBar.createDiv({ cls: "attendance-dash-subtabs" });

    const tabDefs: Array<{ id: DashboardSubTab; label: string }> = [
      { id: "jobs", label: `📁 案件別レポート (${jobEntries.length})` },
      { id: "days", label: `📅 日別ログ (${result.dailySummaries.length})` },
      { id: "errors", label: `⚠️ 要確認 (${result.errorNotes.length})` },
    ];
    for (const def of tabDefs) {
      const btn = subtabs.createEl("button", {
        text: def.label,
        cls:
          state.subTab === def.id
            ? "attendance-dash-subtab-btn is-active"
            : "attendance-dash-subtab-btn",
        attr: { type: "button" },
      });
      btn.addEventListener("click", () => {
        if (state.subTab === def.id) return;
        state.subTab = def.id;
        renderContent();
      });
    }

    if (state.subTab === "jobs" && jobEntries.length > 0) {
      const bulkWrap = subtabBar.createDiv({ cls: "attendance-dash-bulk-actions" });
      const expandAllBtn = bulkWrap.createEl("button", {
        text: "すべて展開",
        cls: "attendance-btn",
        attr: { type: "button" },
      });
      expandAllBtn.addEventListener("click", () => {
        for (const [code] of jobEntries) {
          state.expandedJobs[code] = true;
        }
        renderContent();
      });
      const collapseAllBtn = bulkWrap.createEl("button", {
        text: "すべて閉じる",
        cls: "attendance-btn",
        attr: { type: "button" },
      });
      collapseAllBtn.addEventListener("click", () => {
        for (const [code] of jobEntries) {
          state.expandedJobs[code] = false;
        }
        renderContent();
      });
    } else if (state.subTab === "jobs") {
      subtabBar.createSpan({
        text: "📋 ボタンで HH:mm を即コピー",
        cls: "attendance-card-meta",
      });
    }

    // 5. サブタブ本体
    const bodyEl = container.createDiv({ cls: "attendance-dash-body" });

    if (state.subTab === "jobs") {
      renderJobsTab(bodyEl);
    } else if (state.subTab === "days") {
      renderDaysTab(bodyEl);
    } else {
      renderErrorsTab(bodyEl);
    }
  };

  const renderJobsTab = (bodyEl: HTMLElement): void => {
    if (jobEntries.length === 0) {
      const emptyEl = bodyEl.createDiv({ cls: "attendance-dash-empty-card" });
      emptyEl.createDiv({
        text: "この月の案件別集計データがありません。",
        cls: "attendance-daily-empty-desc",
      });
      return;
    }

    const catByJob = new Map<
      string,
      Array<{ category: string; mins: number; count: number }>
    >();
    for (const item of Object.values(result.catTotals)) {
      const list = catByJob.get(item.jobCode) ?? [];
      list.push({ category: item.category, mins: item.mins, count: item.count });
      catByJob.set(item.jobCode, list);
    }
    for (const list of catByJob.values()) {
      list.sort((a, b) => b.mins - a.mins || a.category.localeCompare(b.category));
    }

    const jobsGrid = bodyEl.createDiv({ cls: "attendance-dash-jobs-grid" });

    for (const [code, mins] of jobEntries) {
      const colorCls = getJobColorClass(code);
      const fullLabel = getFullJobLabel(code);
      const shortLabel = getShortJobLabel(code);
      const sharePct =
        result.totalMins > 0 ? (mins / result.totalMins) * 100 : 0;
      const daysCount = jobWorkedDays.get(code) ?? 0;
      const isExpanded = !!state.expandedJobs[code];
      const cats = catByJob.get(code) ?? [];

      const card = jobsGrid.createDiv({ cls: "attendance-job-card" });

      // アコーディオンヘッダー
      const head = card.createDiv({ cls: "attendance-job-card-head" });
      const toggleBtn = head.createEl("button", {
        cls: "attendance-job-head-toggle",
        attr: { type: "button", "aria-expanded": String(isExpanded) },
      });
      toggleBtn.createSpan({
        text: isExpanded ? "▾" : "▸",
        cls: "attendance-job-chevron",
      });
      toggleBtn.createSpan({
        cls: `attendance-color-dot is-square ${colorCls}`,
      });
      toggleBtn.createSpan({
        text: fullLabel,
        cls: "attendance-job-head-title",
        attr: { title: fullLabel },
      });

      const meta = head.createDiv({ cls: "attendance-job-head-meta" });
      meta.createSpan({
        text: `${daysCount}日稼働`,
        cls: "attendance-job-meta-muted",
      });
      meta.createSpan({
        text: formatHours(mins),
        cls: "attendance-job-head-hours",
      });
      meta.createSpan({
        text: `(${sharePct.toFixed(1)}%)`,
        cls: "attendance-job-meta-muted",
      });
      createCopyClockButton(
        meta,
        mins,
        `${shortLabel} 月間合計`,
        "attendance-dash-copy-btn is-prominent",
      );

      toggleBtn.addEventListener("click", () => {
        state.expandedJobs[code] = !state.expandedJobs[code];
        renderContent();
      });

      // 月間シェアのアクセントバー
      const accentTrack = card.createDiv({ cls: "attendance-job-accent-track" });
      const accentFill = accentTrack.createDiv({
        cls: `attendance-job-accent-fill ${colorCls}`,
      });
      accentFill.style.width = `${Math.min(100, Math.max(0, sharePct))}%`;

      // 展開ボディ: 全幅カテゴリ別内訳（日別実績は日別ログタブへ集約）
      if (isExpanded) {
        const catBody = card.createDiv({ cls: "attendance-dash-cat-section" });
        const catHeader = catBody.createDiv({
          cls: "attendance-dash-cat-header",
        });
        catHeader.createSpan({ text: "カテゴリ" });
        catHeader.createSpan({ text: "JOB内構成比" });
        catHeader.createSpan({ text: "回数", cls: "is-right" });
        catHeader.createSpan({ text: "稼働時間", cls: "is-right" });
        catHeader.createSpan({ text: "コピー", cls: "is-right" });

        const catList = catBody.createDiv({ cls: "attendance-dash-cat-list" });
        for (const cat of cats) {
          const inJobPct = mins > 0 ? (cat.mins / mins) * 100 : 0;
          const inMonthPct =
            result.totalMins > 0 ? (cat.mins / result.totalMins) * 100 : 0;

          const row = catList.createDiv({
            cls: "attendance-dash-cat-row",
            attr: {
              title: `${fullLabel} [${cat.category}] — ${cat.count}回 / 月間全体比率 ${inMonthPct.toFixed(1)}%`,
            },
          });

          // 1. カテゴリピル
          const nameCell = row.createDiv({ cls: "attendance-dash-cat-name-cell" });
          nameCell.createSpan({ cls: `attendance-color-dot ${colorCls}` });
          nameCell.createSpan({
            text: cat.category,
            cls: "attendance-dash-cat-pill",
          });

          // 2. JOB内構成比プログレスバー + %
          const barCell = row.createDiv({ cls: "attendance-dash-cat-bar-cell" });
          const barTrack = barCell.createDiv({
            cls: "attendance-dash-cat-bar-track",
          });
          const barFill = barTrack.createDiv({
            cls: `attendance-dash-cat-bar-fill ${colorCls}`,
          });
          barFill.style.width = `${Math.min(100, Math.max(0, inJobPct))}%`;
          barCell.createSpan({
            text: `${inJobPct.toFixed(1)}%`,
            cls: "attendance-dash-cat-pct",
          });

          // 3. 回数
          row.createDiv({
            text: `${cat.count}回`,
            cls: "attendance-dash-cat-count",
          });

          // 4. 稼働時間
          const timeCell = row.createDiv({ cls: "attendance-dash-cat-time" });
          timeCell.createEl("strong", { text: formatHours(cat.mins) });
          timeCell.createSpan({
            text: ` (${formatHM(cat.mins)})`,
            cls: "attendance-dash-cat-hm",
          });

          // 5. HH:mm コピーボタン
          const copyCell = row.createDiv({ cls: "attendance-dash-cat-copy-cell" });
          createCopyClockButton(
            copyCell,
            cat.mins,
            `${shortLabel} / ${cat.category}`,
          );
        }
      }
    }
  };

  const renderDaysTab = (bodyEl: HTMLElement): void => {
    // フィルタ＆並び替えバー
    const filterBar = bodyEl.createDiv({ cls: "attendance-dash-filter-bar" });
    const pillWrap = filterBar.createDiv({ cls: "attendance-dash-filter-pills" });

    const allPill = pillWrap.createEl("button", {
      text: "すべて",
      cls:
        state.jobFilter === "all"
          ? "attendance-filter-pill is-active"
          : "attendance-filter-pill",
      attr: { type: "button" },
    });
    allPill.addEventListener("click", () => {
      state.jobFilter = "all";
      renderContent();
    });

    for (const [code] of jobEntries) {
      const pill = pillWrap.createEl("button", {
        cls:
          state.jobFilter === code
            ? "attendance-filter-pill is-active"
            : "attendance-filter-pill",
        attr: { type: "button", title: getFullJobLabel(code) },
      });
      pill.createSpan({ cls: `attendance-color-dot ${getJobColorClass(code)}` });
      pill.createSpan({ text: getShortJobLabel(code) });
      pill.addEventListener("click", () => {
        state.jobFilter = state.jobFilter === code ? "all" : code;
        renderContent();
      });
    }

    const sortBtn = filterBar.createEl("button", {
      text: state.sortDesc ? "↓ 新しい順" : "↑ 古い順",
      cls: "attendance-btn",
      attr: { type: "button" },
    });
    sortBtn.addEventListener("click", () => {
      state.sortDesc = !state.sortDesc;
      renderContent();
    });

    const filteredDays = result.dailySummaries
      .filter(
        (d) =>
          state.jobFilter === "all" || (d.jobTotals[state.jobFilter] ?? 0) > 0,
      )
      .sort((a, b) =>
        state.sortDesc
          ? b.fileName.localeCompare(a.fileName)
          : a.fileName.localeCompare(b.fileName),
      );

    if (filteredDays.length === 0) {
      const emptyEl = bodyEl.createDiv({ cls: "attendance-dash-empty-card" });
      emptyEl.createDiv({
        text: "条件に一致する稼働日がありません。",
        cls: "attendance-daily-empty-desc",
      });
      return;
    }

    const dayList = bodyEl.createDiv({ cls: "attendance-dash-day-list" });
    for (const day of filteredDays) {
      const shownMins =
        state.jobFilter === "all"
          ? day.mins
          : (day.jobTotals[state.jobFilter] ?? 0);
      const dayCard = dayList.createDiv({ cls: "attendance-dash-day-card" });

      const head = dayCard.createDiv({ cls: "attendance-dash-day-head" });
      const left = head.createDiv({ cls: "attendance-dash-day-left" });
      createFileLink(
        left,
        app,
        formatDateWithWeekday(day.fileName),
        day.filePath,
        "internal-link attendance-dash-day-link",
      );
      if (errorFilePaths.has(day.filePath)) {
        left.createSpan({
          text: "⚠ 要確認",
          cls: "attendance-dash-error-badge",
        });
      }

      const right = head.createDiv({ cls: "attendance-dash-day-right" });
      right.createSpan({
        text: `${day.startTime}〜${day.lastTime}`,
        cls: "attendance-dash-day-range",
      });
      right.createEl("strong", {
        text: formatHours(shownMins),
        cls: "attendance-dash-day-hours",
      });
      createCopyClockButton(right, shownMins, `${day.fileName} 合計`);

      // JOB比率積み上げバー
      const stackBar = dayCard.createDiv({ cls: "attendance-dash-day-stack" });
      const dayJobEntries = Object.entries(day.jobTotals)
        .filter(([k, v]) => v > 0 && (state.jobFilter === "all" || k === state.jobFilter))
        .sort((a, b) => b[1] - a[1]);
      for (const [code, jm] of dayJobEntries) {
        const seg = stackBar.createDiv({
          cls: `attendance-dash-day-stack-seg ${getJobColorClass(code)}`,
          attr: { title: `${getFullJobLabel(code)}: ${formatHours(jm)}` },
        });
        seg.style.width = `${shownMins > 0 ? (jm / shownMins) * 100 : 0}%`;
      }

      // JOB × カテゴリピル
      const pillsWrap = dayCard.createDiv({ cls: "attendance-dash-day-pills" });
      const dayCats = Object.values(day.catTotals)
        .filter((c) => state.jobFilter === "all" || c.jobCode === state.jobFilter)
        .sort((a, b) => b.mins - a.mins || a.category.localeCompare(b.category));
      for (const cat of dayCats) {
        const pill = pillsWrap.createSpan({
          cls: "attendance-dash-day-cat-pill",
          attr: { title: `${getFullJobLabel(cat.jobCode)} [${cat.category}]` },
        });
        pill.createSpan({
          cls: `attendance-color-dot ${getJobColorClass(cat.jobCode)}`,
        });
        pill.createSpan({ text: cat.category });
        pill.createSpan({
          text: formatHours(cat.mins),
          cls: "attendance-dash-day-cat-hours",
        });
      }
    }
  };

  const renderErrorsTab = (bodyEl: HTMLElement): void => {
    if (result.errorNotes.length === 0) {
      const okCard = bodyEl.createDiv({ cls: "attendance-dash-ok-card" });
      okCard.createDiv({
        text: "✓ 要確認のノートはありません",
        cls: "attendance-dash-ok-title",
      });
      okCard.createDiv({
        text: `${result.targetMonth} の勤怠ログはすべて正常に集計されています。`,
        cls: "attendance-daily-empty-desc",
      });
      return;
    }

    const list = bodyEl.createDiv({ cls: "attendance-dash-error-list" });
    for (const err of result.errorNotes) {
      const card = list.createDiv({ cls: "attendance-dash-error-card" });
      const info = card.createDiv({ cls: "attendance-dash-error-info" });
      info.createDiv({
        text: `⚠ ${formatDateWithWeekday(err.fileName)}`,
        cls: "attendance-dash-error-title",
      });
      info.createDiv({
        text: err.reason,
        cls: "attendance-dash-error-reason",
      });
      const openBtn = card.createEl("button", {
        text: "📄 ノートを開いて修正",
        cls: "attendance-btn",
        attr: { type: "button" },
      });
      openBtn.addEventListener("click", () => {
        void app.workspace.openLinkText(err.filePath, "", false);
      });
    }
  };

  renderContent();
}
