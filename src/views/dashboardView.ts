import { ItemView, WorkspaceLeaf, moment as obsidianMoment } from "obsidian";
const callMoment = obsidianMoment as unknown as () => import("moment").Moment;
import { aggregateMonthly } from "../core/aggregator";
import type AttendanceTrackerPlugin from "../main";
import {
  createDefaultDashboardUIState,
  renderMonthlyDashboard,
} from "../renderers/dashboardRenderer";
import type { DashboardUIState } from "../renderers/dashboardRenderer";
import { getMonthlyDailyNotes } from "../services/dailyNoteService";
import { getJobMasterMap } from "../services/jobMasterService";

export const ATTENDANCE_DASHBOARD_VIEW_TYPE = "attendance-dashboard-view";

export class AttendanceDashboardView extends ItemView {
  private readonly plugin: AttendanceTrackerPlugin;
  private currentMonth: string;
  private uiState: DashboardUIState = createDefaultDashboardUIState();

  constructor(leaf: WorkspaceLeaf, plugin: AttendanceTrackerPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.currentMonth = callMoment().format("YYYY-MM");
  }

  getViewType(): string {
    return ATTENDANCE_DASHBOARD_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "勤怠ダッシュボード";
  }

  getIcon(): string {
    return "bar-chart-2";
  }

  async onOpen(): Promise<void> {
    await this.render();
  }

  async onClose(): Promise<void> {
    this.contentEl.empty();
  }

  async refresh(): Promise<void> {
    await this.render();
  }

  async render(): Promise<void> {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("attendance-dashboard-view");

    const { settings } = this.plugin;
    const jobMasterMap = getJobMasterMap(
      this.app,
      settings.excludeTemplatesPath,
    );
    const files = getMonthlyDailyNotes(
      this.app,
      settings.dailyNoteFolder,
      this.currentMonth,
    );
    const fileInputs = await Promise.all(
      files.map(async (file) => ({
        fileName: file.basename,
        filePath: file.path,
        content: await this.app.vault.cachedRead(file),
      })),
    );

    const result = aggregateMonthly(
      fileInputs,
      this.currentMonth,
      settings.targetHeading,
    );

    renderMonthlyDashboard(
      contentEl,
      this.app,
      result,
      jobMasterMap,
      settings.dailyNoteFolder,
      {
        showToolbar: true,
        dailyTargetMins: Math.round((settings.dailyTargetHours || 8) * 60),
        uiState: this.uiState,
        onMonthChange: (newMonth) => {
          this.currentMonth = newMonth;
          this.uiState = createDefaultDashboardUIState();
          void this.render();
        },
        onRefresh: () => {
          void this.render();
        },
      },
    );
  }
}
