import {
  MarkdownPostProcessorContext,
  MarkdownRenderChild,
  Notice,
  Plugin,
  TFile,
  WorkspaceLeaf,
  moment as obsidianMoment,
} from "obsidian";
const callMoment = obsidianMoment as unknown as () => import("moment").Moment;
import { aggregateMonthly, buildAttendanceJson } from "./core/aggregator";
import { formatDateWithWeekday } from "./core/dailyTimeline";
import { normalizeMonth, parseDailyLogs } from "./core/parser";
import type { AttendanceSettings } from "./core/types";
import { renderDailyAttendance } from "./renderers/dailyRenderer";
import { renderMonthlyDashboard } from "./renderers/dashboardRenderer";
import {
  getMonthlyDailyNotes,
  getTodayDailyNotePath,
} from "./services/dailyNoteService";
import { getJobMasterMap } from "./services/jobMasterService";
import { AttendanceSettingTab, DEFAULT_SETTINGS } from "./settings";
import { runLogAttendanceFlow } from "./ui/logAttendanceFlow";
import {
  ATTENDANCE_DASHBOARD_VIEW_TYPE,
  AttendanceDashboardView,
} from "./views/dashboardView";

function parseCodeBlockOptions(source: string): Record<string, string> {
  const options: Record<string, string> = {};
  for (const rawLine of source.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const sepIndex = line.indexOf(":");
    if (sepIndex === -1) continue;
    const key = line.slice(0, sepIndex).trim();
    const val = line
      .slice(sepIndex + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (key) options[key] = val;
  }
  return options;
}

export default class AttendanceTrackerPlugin extends Plugin {
  settings: AttendanceSettings = { ...DEFAULT_SETTINGS };
  private refreshTimer: number | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.addSettingTab(new AttendanceSettingTab(this.app, this));

    this.registerView(
      ATTENDANCE_DASHBOARD_VIEW_TYPE,
      (leaf) => new AttendanceDashboardView(leaf, this),
    );

    // リボンアイコン
    this.addRibbonIcon("clock", "勤怠ログを記録", () => {
      void runLogAttendanceFlow(this.app, this.settings);
    });
    this.addRibbonIcon("bar-chart-2", "勤怠ダッシュボードを開く", () => {
      void this.activateDashboardView();
    });

    // コマンド
    this.addCommand({
      id: "log-attendance",
      name: "勤怠ログを記録",
      callback: () => {
        void runLogAttendanceFlow(this.app, this.settings);
      },
    });

    this.addCommand({
      id: "open-dashboard",
      name: "勤怠ダッシュボードを開く",
      callback: () => {
        void this.activateDashboardView();
      },
    });

    this.addCommand({
      id: "copy-today-json",
      name: "今日の勤怠JSONをコピー",
      callback: () => {
        void this.copyTodayAttendanceJson();
      },
    });

    // コードブロック: ```attendance
    this.registerMarkdownCodeBlockProcessor(
      "attendance",
      async (_source, el, ctx) => {
        await this.renderDailyCodeBlock(el, ctx);
      },
    );

    // コードブロック: ```attendance-dashboard
    this.registerMarkdownCodeBlockProcessor(
      "attendance-dashboard",
      async (source, el, ctx) => {
        await this.renderDashboardCodeBlock(source, el, ctx);
      },
    );

    // Vault変更時に開いているダッシュボード専用タブをデバウンス更新
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file instanceof TFile && file.extension === "md") {
          this.scheduleDashboardRefresh();
        }
      }),
    );
  }

  onunload(): void {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  async loadSettings(): Promise<void> {
    const loaded = (await this.loadData()) as Partial<AttendanceSettings> | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.scheduleDashboardRefresh();
  }

  async activateDashboardView(): Promise<void> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null = null;
    const leaves = workspace.getLeavesOfType(ATTENDANCE_DASHBOARD_VIEW_TYPE);

    if (leaves.length > 0) {
      leaf = leaves[0];
    } else {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({
        type: ATTENDANCE_DASHBOARD_VIEW_TYPE,
        active: true,
      });
    }

    await workspace.revealLeaf(leaf);
  }

  private scheduleDashboardRefresh(): void {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      const leaves = this.app.workspace.getLeavesOfType(
        ATTENDANCE_DASHBOARD_VIEW_TYPE,
      );
      for (const leaf of leaves) {
        if (leaf.view instanceof AttendanceDashboardView) {
          void leaf.view.refresh();
        }
      }
    }, 500);
  }

  private async copyTodayAttendanceJson(): Promise<void> {
    const filePath = getTodayDailyNotePath(this.settings);
    const file = this.app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof TFile)) {
      new Notice(`⚠️ 今日のデイリーノートが見つかりません: ${filePath}`);
      return;
    }

    const content = await this.app.vault.cachedRead(file);
    const parsed = parseDailyLogs(content, {
      targetHeading: this.settings.targetHeading,
      fallbackToFullContent: true,
    });
    const payload = buildAttendanceJson(parsed.records);
    await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
    new Notice(`📋 今日の勤怠JSON（${payload.length}件）をコピーしました`);
  }

  private async renderDailyCodeBlock(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
  ): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
    if (!(file instanceof TFile)) {
      el.createEl("p", { text: "⚠️ 対象ノートを読み込めませんでした。" });
      return;
    }

    const child = new MarkdownRenderChild(el);
    let catOpen = true;
    let timer: number | null = null;

    const renderNow = async () => {
      const target = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
      if (!(target instanceof TFile)) return;
      const content = await this.app.vault.cachedRead(target);
      const jobMasterMap = getJobMasterMap(
        this.app,
        this.settings.excludeTemplatesPath,
      );
      const targetHours =
        Number.isFinite(this.settings.dailyTargetHours) &&
        this.settings.dailyTargetHours > 0
          ? this.settings.dailyTargetHours
          : 8;

      renderDailyAttendance(el, content, jobMasterMap, this.settings.targetHeading, {
        title: formatDateWithWeekday(target.basename),
        isToday: target.path === getTodayDailyNotePath(this.settings),
        targetMins: Math.round(targetHours * 60),
        initialCatOpen: catOpen,
        onToggleCat: (open) => {
          catOpen = open;
        },
        onLogAttendance: () => {
          void runLogAttendanceFlow(this.app, this.settings, target);
        },
      });
    };

    const scheduleRender = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        void renderNow();
      }, 150);
    };

    child.registerEvent(
      this.app.vault.on("modify", (modifiedFile) => {
        if (modifiedFile.path === ctx.sourcePath) {
          scheduleRender();
        }
      }),
    );
    child.registerEvent(
      this.app.metadataCache.on("changed", (changedFile) => {
        if (changedFile.path === ctx.sourcePath) {
          scheduleRender();
        }
      }),
    );
    child.register(() => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    });

    ctx.addChild(child);
    await renderNow();
  }

  private async renderDashboardCodeBlock(
    source: string,
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
  ): Promise<void> {
    const options = parseCodeBlockOptions(source);
    const folder = options.folder || this.settings.dailyNoteFolder;

    const sourceFile = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
    const fm =
      sourceFile instanceof TFile
        ? this.app.metadataCache.getFileCache(sourceFile)?.frontmatter
        : null;

    // 優先順: ブロック内 month > Frontmatter target_month > 当月
    const targetMonth =
      normalizeMonth(options.month) ||
      normalizeMonth(fm?.target_month) ||
      callMoment().format("YYYY-MM");

    const jobMasterMap = getJobMasterMap(
      this.app,
      this.settings.excludeTemplatesPath,
    );
    const files = getMonthlyDailyNotes(this.app, folder, targetMonth);
    const fileInputs = await Promise.all(
      files.map(async (file) => ({
        fileName: file.basename,
        filePath: file.path,
        content: await this.app.vault.cachedRead(file),
      })),
    );

    const result = aggregateMonthly(
      fileInputs,
      targetMonth,
      this.settings.targetHeading,
    );

    renderMonthlyDashboard(el, this.app, result, jobMasterMap, folder, {
      showToolbar: false,
      dailyTargetMins: Math.round((this.settings.dailyTargetHours || 8) * 60),
    });
  }
}
