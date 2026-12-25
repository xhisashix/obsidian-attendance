import { App, PluginSettingTab, Setting } from "obsidian";
import type AttendanceTrackerPlugin from "./main";
import type { AttendanceSettings } from "./core/types";

export const DEFAULT_SETTINGS: AttendanceSettings = {
  dailyNoteFolder: "diary",
  dailyNoteFormat: "YYYY-MM-DD",
  targetHeading: "## 勤怠ログ",
  excludeTemplatesPath: "templates",
  timeStepMinutes: 30,
  dailyTargetHours: 8,
  createDailyNoteIfMissing: true,
};

export class AttendanceSettingTab extends PluginSettingTab {
  plugin: AttendanceTrackerPlugin;

  constructor(app: App, plugin: AttendanceTrackerPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Attendance Tracker 設定" });

    new Setting(containerEl)
      .setName("デイリーノートフォルダ")
      .setDesc("デイリーノートが保存されているフォルダパス（例: diary / DailyNotes）。空欄で Vault ルート。")
      .addText((text) =>
        text
          .setPlaceholder("diary")
          .setValue(this.plugin.settings.dailyNoteFolder)
          .onChange(async (value) => {
            this.plugin.settings.dailyNoteFolder = value.trim().replace(/\/+$/, "");
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("デイリーノートファイル名フォーマット")
      .setDesc("moment.js 形式の日付フォーマット（例: YYYY-MM-DD）")
      .addText((text) =>
        text
          .setPlaceholder("YYYY-MM-DD")
          .setValue(this.plugin.settings.dailyNoteFormat)
          .onChange(async (value) => {
            this.plugin.settings.dailyNoteFormat = value.trim() || "YYYY-MM-DD";
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("勤怠ログの見出し")
      .setDesc("勤怠ログを記録・集計するセクション見出し（例: ## 勤怠ログ）")
      .addText((text) =>
        text
          .setPlaceholder("## 勤怠ログ")
          .setValue(this.plugin.settings.targetHeading)
          .onChange(async (value) => {
            this.plugin.settings.targetHeading = value.trim() || "## 勤怠ログ";
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("テンプレート除外パス")
      .setDesc("JOBマスタ走査から除外するフォルダ名（大文字・小文字を区別しません）。複数指定はカンマ区切り。")
      .addText((text) =>
        text
          .setPlaceholder("templates")
          .setValue(this.plugin.settings.excludeTemplatesPath)
          .onChange(async (value) => {
            this.plugin.settings.excludeTemplatesPath = value.trim();
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("時刻選択の区切り（分）")
      .setDesc("打刻時に候補表示する区切り間隔（15分 / 30分 など）")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("15", "15分")
          .addOption("30", "30分")
          .addOption("60", "60分")
          .setValue(String(this.plugin.settings.timeStepMinutes))
          .onChange(async (value) => {
            this.plugin.settings.timeStepMinutes = Number(value) || 30;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("1日の目標稼働時間（時間）")
      .setDesc("日次集計カードに表示する1日の目標稼働時間（例: 8 / 7.5 / 7.75）。0.5〜24 の範囲で指定します。")
      .addText((text) =>
        text
          .setPlaceholder("8")
          .setValue(String(this.plugin.settings.dailyTargetHours ?? 8))
          .onChange(async (value) => {
            const parsed = Number(value.trim());
            this.plugin.settings.dailyTargetHours =
              Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 24
                ? parsed
                : 8;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("デイリーノート未作成時に自動作成")
      .setDesc("打刻時に当日のデイリーノートが存在しない場合、勤怠ログ見出し付きで新規作成します。")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.createDailyNoteIfMissing)
          .onChange(async (value) => {
            this.plugin.settings.createDailyNoteIfMissing = value;
            await this.plugin.saveSettings();
          }),
      );
  }
}
