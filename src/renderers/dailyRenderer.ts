import { Notice } from "obsidian";
import { buildAttendanceJson } from "../core/aggregator";
import {
  buildDailyTimeline,
  formatMinutesAsClock,
  formatShortJobLabel,
  padTime,
} from "../core/dailyTimeline";
import { formatHM, formatHours, parseDailyLogs } from "../core/parser";
import type { DailyStatus } from "../core/dailyTimeline";
import type { JobMasterMap } from "../core/types";

export interface DailyRenderOptions {
  title?: string;
  isToday?: boolean;
  targetMins?: number;
  initialCatOpen?: boolean;
  onToggleCat?: (open: boolean) => void;
  onLogAttendance?: () => void;
}

const JOB_COLOR_COUNT = 6;

function getStatusBadgeInfo(
  status: DailyStatus,
): { text: string; cls: string } | null {
  switch (status) {
    case "finished":
      return { text: "🏁 退勤済", cls: "is-finished" };
    case "working":
      return { text: "● 稼働中", cls: "is-working" };
    case "recorded":
      return { text: "✓ 記録済", cls: "is-recorded" };
    default:
      return null;
  }
}

export function renderDailyAttendance(
  container: HTMLElement,
  content: string,
  jobMasterMap: JobMasterMap,
  targetHeading: string,
  options: DailyRenderOptions = {},
): void {
  container.empty();
  container.addClass("attendance-daily");

  const parsed = parseDailyLogs(content, {
    targetHeading,
    fallbackToFullContent: true,
  });
  const model = buildDailyTimeline(parsed, {
    isToday: options.isToday,
    targetMins: options.targetMins,
  });

  // JOBコード別の決定的なカラークラス割当（稼働時間降順）
  const jobEntries = Object.entries(parsed.jobTotals).sort(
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

  // 1. ヘッダー行
  const headerEl = container.createDiv({ cls: "attendance-daily-header" });
  const titleGroup = headerEl.createDiv({ cls: "attendance-daily-title-group" });
  if (options.title) {
    titleGroup.createDiv({
      text: options.title,
      cls: "attendance-daily-title",
    });
  }
  const badgeInfo = getStatusBadgeInfo(model.status);
  if (badgeInfo) {
    titleGroup.createSpan({
      text: badgeInfo.text,
      cls: `attendance-status-badge ${badgeInfo.cls}`,
    });
  }

  const actionsEl = headerEl.createDiv({ cls: "attendance-daily-actions" });
  if (options.onLogAttendance) {
    const logBtn = actionsEl.createEl("button", {
      text: "＋ 打刻を記録",
      cls: "attendance-btn attendance-btn-primary",
      attr: { type: "button" },
    });
    logBtn.addEventListener("click", () => {
      options.onLogAttendance?.();
    });
  }
  if (parsed.records.length > 0) {
    const copyBtn = actionsEl.createEl("button", {
      text: "📋 JSONコピー",
      cls: "attendance-btn attendance-copy-btn",
      attr: { type: "button" },
    });
    copyBtn.addEventListener("click", async () => {
      const payload = buildAttendanceJson(parsed.records);
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      new Notice("勤怠データをクリップボードにコピーしました");
    });
  }

  // 2. エラー警告バナー
  if (parsed.errors.length > 0) {
    const warnEl = container.createDiv({ cls: "attendance-warning" });
    warnEl.setText(`⚠️ 要確認: ${parsed.errors.join(", ")}`);
  }

  // 3. 未記録時の空状態カード
  if (model.status === "empty") {
    const emptyCard = container.createDiv({ cls: "attendance-daily-empty-card" });
    emptyCard.createDiv({
      text: "📭 勤怠ログがまだ記録されていません",
      cls: "attendance-daily-empty-title",
    });
    emptyCard.createDiv({
      text: "「＋ 打刻を記録」またはコマンドパレットから始業打刻すると、タイムラインと稼働シェアが自動表示されます。",
      cls: "attendance-daily-empty-desc",
    });
    if (options.onLogAttendance) {
      const firstBtn = emptyCard.createEl("button", {
        text: "＋ 最初の打刻を記録",
        cls: "attendance-btn attendance-btn-primary",
        attr: { type: "button" },
      });
      firstBtn.addEventListener("click", () => {
        options.onLogAttendance?.();
      });
    }
    return;
  }

  // 4. KPIミニカード（4枚）
  const kpiGrid = container.createDiv({ cls: "attendance-kpi-grid" });

  // KPI 1: 合計稼働
  const targetHoursStr = (model.targetMins / 60).toFixed(2);
  const totalCard = kpiGrid.createDiv({ cls: "attendance-kpi-card" });
  totalCard.createDiv({
    text: `合計稼働（目標 ${targetHoursStr} h）`,
    cls: "attendance-kpi-label",
  });
  const totalValRow = totalCard.createDiv({ cls: "attendance-kpi-value-row" });
  totalValRow.createSpan({
    text: formatHours(parsed.totalMins),
    cls: "attendance-kpi-value",
  });
  totalValRow.createSpan({
    text: `(${formatHM(parsed.totalMins)})`,
    cls: "attendance-kpi-sub-inline",
  });
  const kpiTrack = totalCard.createDiv({ cls: "attendance-kpi-progress-track" });
  const kpiFill = kpiTrack.createDiv({ cls: "attendance-kpi-progress-fill" });
  kpiFill.style.width = `${model.targetProgressPct}%`;
  if (parsed.totalMins >= model.targetMins) {
    kpiFill.addClass("is-achieved");
  }
  const diffText =
    model.targetDiffMins === 0
      ? `目標達成 (${targetHoursStr} h ぴったり)`
      : model.targetDiffMins > 0
        ? `目標比 +${formatHM(model.targetDiffMins)}`
        : `目標まで残り ${formatHM(-model.targetDiffMins)}`;
  totalCard.createDiv({ text: diffText, cls: "attendance-kpi-sub" });

  // KPI 2: 勤務時間帯
  const spanCard = kpiGrid.createDiv({ cls: "attendance-kpi-card" });
  spanCard.createDiv({ text: "勤務時間帯", cls: "attendance-kpi-label" });
  spanCard.createDiv({
    text:
      model.startTime && model.endTime
        ? `${model.startTime} - ${model.endTime}`
        : model.startTime || "—",
    cls: "attendance-kpi-value is-mono",
  });
  spanCard.createDiv({
    text: `休憩 ${formatHM(model.breakMins)} ・ 最終打刻 ${
      parsed.lastLogTime ? padTime(parsed.lastLogTime) : "—"
    }`,
    cls: "attendance-kpi-sub",
  });

  // KPI 3: メイン案件
  const topJobCard = kpiGrid.createDiv({ cls: "attendance-kpi-card" });
  topJobCard.createDiv({ text: "メイン案件", cls: "attendance-kpi-label" });
  if (jobEntries.length > 0) {
    const [topCode, topMins] = jobEntries[0];
    const topPct =
      parsed.totalMins > 0 ? Math.round((topMins / parsed.totalMins) * 100) : 0;
    const topRow = topJobCard.createDiv({ cls: "attendance-kpi-job-row" });
    topRow.createSpan({
      cls: `attendance-color-dot is-square ${getJobColorClass(topCode)}`,
    });
    topRow.createSpan({
      text: getShortJobLabel(topCode),
      cls: "attendance-kpi-job-name",
      attr: { title: getFullJobLabel(topCode) },
    });
    topJobCard.createDiv({
      text: `${formatHours(topMins)}（全体の ${topPct}%）`,
      cls: "attendance-kpi-sub",
    });
  } else {
    topJobCard.createDiv({ text: "—", cls: "attendance-kpi-value" });
    topJobCard.createDiv({ text: "作業記録待ち", cls: "attendance-kpi-sub" });
  }

  // KPI 4: 記録タスク / 状態
  const countCard = kpiGrid.createDiv({ cls: "attendance-kpi-card" });
  countCard.createDiv({ text: "記録タスク / 状態", cls: "attendance-kpi-label" });
  countCard.createDiv({
    text: `${parsed.records.length} 件`,
    cls: "attendance-kpi-value",
  });
  countCard.createDiv({
    text:
      parsed.errors.length > 0
        ? `⚠ 要確認 ${parsed.errors.length}件`
        : "✓ 記法エラーなし",
    cls: `attendance-kpi-sub ${
      parsed.errors.length > 0 ? "is-warning" : "is-ok"
    }`,
  });

  // 5. 1日のタイムラインバー
  const timelineCard = container.createDiv({
    cls: "attendance-card attendance-timeline-card",
  });
  const timelineHeader = timelineCard.createDiv({
    cls: "attendance-card-header",
  });
  timelineHeader.createDiv({
    text: "🕒 1日のタイムライン",
    cls: "attendance-card-title",
  });
  const axisStartLabel = formatMinutesAsClock(model.axisStartMins);
  const axisEndLabel = formatMinutesAsClock(model.axisEndMins);
  timelineHeader.createDiv({
    text: `横軸: ${axisStartLabel} 〜 ${axisEndLabel}`,
    cls: "attendance-card-meta",
  });

  if (model.segments.length === 0) {
    const waitTrack = timelineCard.createDiv({
      cls: "attendance-timeline-track is-empty",
    });
    waitTrack.createSpan({
      text: `🌅 ${model.startTime ?? ""} 業務開始 — 作業を打刻するとタイムラインが表示されます`,
      cls: "attendance-timeline-empty-text",
    });
  } else {
    const scrollWrap = timelineCard.createDiv({
      cls: "attendance-timeline-scroll",
    });
    const innerWrap = scrollWrap.createDiv({
      cls: "attendance-timeline-inner",
    });
    const trackEl = innerWrap.createDiv({ cls: "attendance-timeline-track" });
    const ticksEl = innerWrap.createDiv({ cls: "attendance-timeline-ticks" });

    for (const tick of model.ticks) {
      const tickSpan = ticksEl.createSpan({
        text: tick.label,
        cls: "attendance-timeline-tick",
      });
      tickSpan.style.left = `${tick.leftPct}%`;
      if (tick.leftPct <= 0) {
        tickSpan.addClass("is-start");
      } else if (tick.leftPct >= 100) {
        tickSpan.addClass("is-end");
      }
    }

    const defaultDetailText =
      "バーをクリック／ホバーすると詳細コメントを表示します";
    const detailEl = timelineCard.createDiv({
      text: defaultDetailText,
      cls: "attendance-timeline-detail",
    });

    const axisSpan = model.axisEndMins - model.axisStartMins;
    let selectedBtn: HTMLButtonElement | null = null;
    let selectedDetail: string | null = null;

    model.segments.forEach((seg) => {
      const leftPct = ((seg.startMins - model.axisStartMins) / axisSpan) * 100;
      const widthPct = (seg.mins / axisSpan) * 100;

      const isBreak = seg.type === "break";
      const segDetail = isBreak
        ? `☕ 休憩 ${seg.start}〜${seg.end}（${formatHM(seg.mins)}）`
        : `${getShortJobLabel(seg.jobCode)} [${seg.category}] ${seg.start}〜${seg.end}（${formatHM(seg.mins)}）${seg.comment ? ` — ${seg.comment}` : ""}`;

      const btn = trackEl.createEl("button", {
        cls: isBreak
          ? "attendance-timeline-seg attendance-seg-break"
          : `attendance-timeline-seg ${getJobColorClass(seg.jobCode)}`,
        attr: {
          type: "button",
          title: segDetail,
          "aria-label": segDetail,
        },
      });
      btn.style.left = `calc(${leftPct}% + 1px)`;
      btn.style.width = `max(6px, calc(${widthPct}% - 2px))`;

      const labelText = isBreak
        ? widthPct >= 8
          ? "休憩"
          : ""
        : widthPct >= 12
          ? seg.category
          : "";
      if (labelText) {
        btn.createSpan({
          text: labelText,
          cls: "attendance-timeline-seg-label",
        });
      }

      btn.addEventListener("mouseenter", () => {
        detailEl.setText(segDetail);
      });
      btn.addEventListener("mouseleave", () => {
        detailEl.setText(
          selectedDetail ? `選択中: ${selectedDetail}` : defaultDetailText,
        );
      });
      btn.addEventListener("click", () => {
        if (selectedBtn === btn) {
          btn.removeClass("is-selected");
          selectedBtn = null;
          selectedDetail = null;
          detailEl.setText(defaultDetailText);
        } else {
          selectedBtn?.removeClass("is-selected");
          btn.addClass("is-selected");
          selectedBtn = btn;
          selectedDetail = segDetail;
          detailEl.setText(`選択中: ${segDetail}`);
        }
      });
    });
  }

  // 6. 下部2カラム（左: JOBシェア & カテゴリ詳細 / 右: 時系列ログ）
  const columnsEl = container.createDiv({ cls: "attendance-daily-columns" });

  // 左カラム
  const sideCol = columnsEl.createDiv({ cls: "attendance-col-side" });

  // 左1: JOB別 稼働シェア
  const shareCard = sideCol.createDiv({ cls: "attendance-card" });
  shareCard.createDiv({
    text: "📁 JOB別 稼働シェア",
    cls: "attendance-card-title",
  });
  if (jobEntries.length === 0) {
    shareCard.createDiv({
      text: "まだ作業ログがありません。",
      cls: "attendance-card-empty",
    });
  } else {
    const shareList = shareCard.createDiv({ cls: "attendance-share-list" });
    for (const [code, mins] of jobEntries) {
      const pct = parsed.totalMins > 0 ? (mins / parsed.totalMins) * 100 : 0;
      const itemEl = shareList.createDiv({ cls: "attendance-share-item" });
      const topRow = itemEl.createDiv({ cls: "attendance-share-row" });
      const leftInfo = topRow.createDiv({ cls: "attendance-share-name-wrap" });
      leftInfo.createSpan({
        cls: `attendance-color-dot is-square ${getJobColorClass(code)}`,
      });
      leftInfo.createSpan({
        text: getFullJobLabel(code),
        cls: "attendance-share-name",
        attr: { title: getFullJobLabel(code) },
      });
      const rightVal = topRow.createDiv({ cls: "attendance-share-val" });
      rightVal.createEl("strong", { text: formatHours(mins) });
      rightVal.createSpan({
        text: ` ${Math.round(pct)}%`,
        cls: "attendance-share-pct",
      });

      const barTrack = itemEl.createDiv({ cls: "attendance-share-track" });
      const barFill = barTrack.createDiv({
        cls: `attendance-share-fill ${getJobColorClass(code)}`,
      });
      barFill.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    }
  }

  // 左2: 折りたたみ可能な JOB × カテゴリ詳細
  const catEntries = Object.values(parsed.catTotals).sort(
    (a, b) => a.jobCode.localeCompare(b.jobCode) || b.mins - a.mins,
  );
  if (catEntries.length > 0) {
    let catOpen = options.initialCatOpen ?? true;
    const catCard = sideCol.createDiv({ cls: "attendance-card" });
    const toggleBtn = catCard.createEl("button", {
      cls: "attendance-cat-toggle",
      attr: { type: "button", "aria-expanded": String(catOpen) },
    });
    toggleBtn.createSpan({
      text: `🏷️ JOB × カテゴリ詳細 (${catEntries.length})`,
      cls: "attendance-card-title",
    });
    const indicatorEl = toggleBtn.createSpan({
      text: catOpen ? "▾ 閉じる" : "▸ 開く",
      cls: "attendance-card-meta",
    });

    const catList = catCard.createDiv({ cls: "attendance-cat-list" });
    if (!catOpen) catList.addClass("is-hidden");

    for (const item of catEntries) {
      const jobTotal = parsed.jobTotals[item.jobCode] || 1;
      const inJobRatio = Math.round((item.mins / jobTotal) * 100);
      const dayRatio =
        parsed.totalMins > 0
          ? ((item.mins / parsed.totalMins) * 100).toFixed(1)
          : "0.0";

      const row = catList.createDiv({
        cls: "attendance-cat-row",
        attr: {
          title: `${getFullJobLabel(item.jobCode)} [${item.category}] — ${item.count}回 / 日内比率 ${dayRatio}%`,
        },
      });
      const leftEl = row.createDiv({ cls: "attendance-cat-left" });
      leftEl.createSpan({
        cls: `attendance-color-dot ${getJobColorClass(item.jobCode)}`,
      });
      leftEl.createSpan({
        text: getShortJobLabel(item.jobCode),
        cls: "attendance-cat-job",
      });
      leftEl.createSpan({
        text: item.category,
        cls: "attendance-pill",
      });
      const rightEl = row.createDiv({ cls: "attendance-cat-val" });
      rightEl.appendText(`${formatHours(item.mins)} `);
      rightEl.createSpan({
        text: `(${inJobRatio}%)`,
        cls: "attendance-cat-pct",
      });

      const copyValue = formatMinutesAsClock(item.mins);
      const shortLabel = getShortJobLabel(item.jobCode);
      const copyBtn = rightEl.createEl("button", {
        text: "📋",
        cls: "attendance-cat-copy-btn",
        attr: {
          type: "button",
          title: `${copyValue} をコピー`,
          "aria-label": `${shortLabel} ${item.category} の稼働時間 ${copyValue} をコピー`,
        },
      });
      let resetTimer: number | null = null;
      copyBtn.addEventListener("click", async () => {
        await navigator.clipboard.writeText(copyValue);
        copyBtn.setText("✓");
        copyBtn.addClass("is-copied");
        if (resetTimer !== null) window.clearTimeout(resetTimer);
        resetTimer = window.setTimeout(() => {
          resetTimer = null;
          copyBtn.setText("📋");
          copyBtn.removeClass("is-copied");
        }, 1200);
        new Notice(
          `📋 稼働時間「${copyValue}」をコピーしました（${shortLabel} / ${item.category}）`,
        );
      });
    }

    toggleBtn.addEventListener("click", () => {
      catOpen = !catOpen;
      toggleBtn.setAttribute("aria-expanded", String(catOpen));
      indicatorEl.setText(catOpen ? "▾ 閉じる" : "▸ 開く");
      catList.toggleClass("is-hidden", !catOpen);
      options.onToggleCat?.(catOpen);
    });
  }

  // 右カラム: 縦型時系列ログ
  const mainCol = columnsEl.createDiv({
    cls: "attendance-card attendance-col-main",
  });
  const breakCount = model.segments.filter((s) => s.type === "break").length;
  const logHeader = mainCol.createDiv({ cls: "attendance-card-header" });
  const countLabel =
    breakCount > 0
      ? `📝 時系列ログ（${parsed.records.length}件 + 休憩${breakCount}件）`
      : `📝 時系列ログ（${parsed.records.length}件）`;
  logHeader.createDiv({ text: countLabel, cls: "attendance-card-title" });
  logHeader.createDiv({ text: "時系列表示", cls: "attendance-card-meta" });

  const logList = mainCol.createDiv({ cls: "attendance-log-list" });
  if (model.segments.length === 0) {
    const startItem = logList.createDiv({ cls: "attendance-log-item" });
    startItem.createDiv({
      text: model.startTime ?? "",
      cls: "attendance-log-time",
    });
    const rail = startItem.createDiv({ cls: "attendance-log-rail" });
    rail.createSpan({ cls: "attendance-color-dot attendance-dot-break" });
    const body = startItem.createDiv({ cls: "attendance-log-body" });
    body.createDiv({
      text: `🌅 業務開始（${model.startTime ?? ""}）`,
      cls: "attendance-log-card is-break",
    });
  } else {
    model.segments.forEach((seg, idx) => {
      const isLast = idx === model.segments.length - 1;
      const itemEl = logList.createDiv({ cls: "attendance-log-item" });
      itemEl.createDiv({ text: seg.start, cls: "attendance-log-time" });

      const rail = itemEl.createDiv({ cls: "attendance-log-rail" });
      rail.createSpan({
        cls:
          seg.type === "break"
            ? "attendance-color-dot attendance-dot-break"
            : `attendance-color-dot ${getJobColorClass(seg.jobCode)}`,
      });
      if (!isLast) {
        rail.createSpan({ cls: "attendance-log-line" });
      }

      const bodyWrap = itemEl.createDiv({ cls: "attendance-log-body" });
      if (seg.type === "break") {
        const breakCard = bodyWrap.createDiv({
          cls: "attendance-log-card is-break",
        });
        breakCard.createSpan({
          text: `☕ 休憩（${seg.start} 〜 ${seg.end}）`,
        });
        breakCard.createSpan({
          text: formatHM(seg.mins),
          cls: "attendance-log-break-dur",
        });
      } else {
        const workCard = bodyWrap.createDiv({ cls: "attendance-log-card" });
        const headRow = workCard.createDiv({ cls: "attendance-log-card-head" });
        const metaWrap = headRow.createDiv({ cls: "attendance-log-meta" });
        metaWrap.createSpan({
          text: getShortJobLabel(seg.jobCode),
          cls: "attendance-log-job",
          attr: { title: getFullJobLabel(seg.jobCode) },
        });
        metaWrap.createSpan({
          text: seg.category,
          cls: "attendance-pill",
        });
        metaWrap.createSpan({
          text: `${seg.start}〜${seg.end}`,
          cls: "attendance-log-range",
        });
        headRow.createSpan({
          text: formatHM(seg.mins),
          cls: "attendance-duration-badge",
        });
        if (seg.comment) {
          workCard.createDiv({
            text: seg.comment,
            cls: "attendance-log-comment",
          });
        }
      }
    });
  }
}
