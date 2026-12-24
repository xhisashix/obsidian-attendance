import {
  App,
  Notice,
  TFile,
  moment as obsidianMoment,
  normalizePath,
} from "obsidian";
const callMoment = obsidianMoment as unknown as () => import("moment").Moment;
import { insertLogLine } from "../core/parser";
import type { AttendanceSettings } from "../core/types";

export function getTodayDailyNotePath(settings: AttendanceSettings): string {
  const todayFileName = callMoment().format(settings.dailyNoteFormat || "YYYY-MM-DD");
  const folder = settings.dailyNoteFolder.trim().replace(/^\/+|\/+$/g, "");
  return normalizePath(
    folder ? `${folder}/${todayFileName}.md` : `${todayFileName}.md`,
  );
}

async function ensureFolderExists(app: App, folderPath: string): Promise<void> {
  const clean = normalizePath(folderPath.trim().replace(/^\/+|\/+$/g, ""));
  if (!clean) return;
  if (app.vault.getAbstractFileByPath(clean)) return;

  const parts = clean.split("/");
  let current = "";
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    if (!app.vault.getAbstractFileByPath(current)) {
      await app.vault.createFolder(current);
    }
  }
}

export async function getOrCreateTodayDailyNote(
  app: App,
  settings: AttendanceSettings,
): Promise<TFile | null> {
  const filePath = getTodayDailyNotePath(settings);
  const existing = app.vault.getAbstractFileByPath(filePath);
  if (existing instanceof TFile) {
    return existing;
  }

  if (!settings.createDailyNoteIfMissing) {
    new Notice(`⚠️ デイリーノートが見つかりません: ${filePath}`);
    return null;
  }

  const folder = settings.dailyNoteFolder.trim().replace(/^\/+|\/+$/g, "");
  if (folder) {
    await ensureFolderExists(app, folder);
  }

  const heading = settings.targetHeading.trim() || "## 勤怠ログ";
  const initialContent = `${heading}\n\n### 勤怠集計\n\n\`\`\`attendance\n\`\`\`\n`;
  const created = await app.vault.create(filePath, initialContent);
  new Notice(`📝 デイリーノートを作成しました: ${filePath}`);
  return created;
}

export function getMonthlyDailyNotes(
  app: App,
  folder: string,
  targetMonth: string,
): TFile[] {
  const cleanFolder = folder.trim().replace(/^\/+|\/+$/g, "");
  const files = app.vault.getMarkdownFiles().filter((file) => {
    const inFolder = cleanFolder
      ? file.path.startsWith(`${cleanFolder}/`)
      : true;
    return inFolder && file.basename.startsWith(targetMonth);
  });

  files.sort((a, b) => a.basename.localeCompare(b.basename));
  return files;
}

export async function appendLogToDailyNote(
  app: App,
  file: TFile,
  targetHeading: string,
  newLogLine: string,
): Promise<void> {
  await app.vault.process(file, (data) =>
    insertLogLine(data, targetHeading, newLogLine),
  );
}
