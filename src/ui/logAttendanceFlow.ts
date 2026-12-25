import { App, Notice, TFile, moment as obsidianMoment } from "obsidian";
const callMoment = obsidianMoment as unknown as () => import("moment").Moment;
import { TIME_INPUT_REGEX, getLastLogTime } from "../core/parser";
import type { AttendanceSettings } from "../core/types";
import {
  appendLogToDailyNote,
  getOrCreateTodayDailyNote,
} from "../services/dailyNoteService";
import { getActiveJobMasters } from "../services/jobMasterService";
import { promptText } from "./inputModal";
import { pickFromList } from "./suggestModals";

interface JobChoice {
  label: string;
  code: string;
  categories: string[];
}

interface TimeChoice {
  label: string;
  value: string;
}

export async function runLogAttendanceFlow(
  app: App,
  settings: AttendanceSettings,
  explicitFile?: TFile,
): Promise<void> {
  // 1. 対象デイリーノート取得（未指定時は当日ノートを自動作成設定に応じて取得）
  const targetFile =
    explicitFile ?? (await getOrCreateTodayDailyNote(app, settings));
  if (!targetFile) return;

  const content = await app.vault.read(targetFile);
  const lastTime = getLastLogTime(content, settings.targetHeading) ?? "未記録";

  // 2. JOBリストの抽出
  const activeJobs = getActiveJobMasters(app, settings.excludeTemplatesPath);
  const jobChoices: JobChoice[] = [
    { label: "🌅 業務開始（始業打刻）", code: "開始", categories: [] },
    ...activeJobs.map((j) => ({
      label: j.label,
      code: j.code,
      categories: j.categories,
    })),
    { label: "☕ 休憩終了（昼休み明け）", code: "休憩", categories: [] },
    { label: "🏁 業務終了（退勤打刻）", code: "終了", categories: [] },
  ];

  // 3. JOBを選択
  const selectedJob = await pickFromList(
    app,
    jobChoices,
    (j) => j.label,
    `【前回記録: ${lastTime}】完了したJOBを選択してください`,
  );
  if (!selectedJob) return;

  // 4. 終了時刻の選択
  const step = Math.max(1, settings.timeStepMinutes || 30);
  const nowMoment = callMoment();
  const nowStr = nowMoment.format("HH:mm");
  const roundedMinutes = Math.floor(nowMoment.minutes() / step) * step;
  const roundedBase = nowMoment.clone().minutes(roundedMinutes).seconds(0);
  const roundedStr = roundedBase.format("HH:mm");
  const next1Str = roundedBase.clone().add(step, "minutes").format("HH:mm");
  const prev1Str = roundedBase.clone().subtract(step, "minutes").format("HH:mm");
  const prev2Str = roundedBase
    .clone()
    .subtract(step * 2, "minutes")
    .format("HH:mm");

  const timeOptions: TimeChoice[] = [
    { label: `⏱️ 現在時刻 (${nowStr})`, value: nowStr },
    { label: `⏩ 直後の区切り (${next1Str})`, value: next1Str },
    { label: `🎯 直近の区切り (${roundedStr})`, value: roundedStr },
    { label: `⏪ 1つ前の区切り (${prev1Str})`, value: prev1Str },
    { label: `⏪ 2つ前の区切り (${prev2Str})`, value: prev2Str },
    { label: "⌨️ 時刻を直接入力する (HH:mm)", value: "MANUAL" },
  ];

  const selectedTime = await pickFromList(
    app,
    timeOptions,
    (t) => t.label,
    `[${selectedJob.code}] 終了した時刻を選択（開始: ${lastTime}〜）`,
  );
  if (!selectedTime) return;

  let endTime = selectedTime.value;
  if (endTime === "MANUAL") {
    const manual = await promptText(app, {
      title: "終了時刻を入力してください (例: 11:00)",
      placeholder: "HH:mm",
      initialValue: roundedStr,
      validator: (val) => {
        const trimmed = val.trim();
        if (!TIME_INPUT_REGEX.test(trimmed)) {
          return "HH:mm 形式で入力してください（例: 09:30 / 18:00）";
        }
        return null;
      },
    });
    if (manual === null) return;
    const match = manual.trim().match(TIME_INPUT_REGEX);
    if (!match) return;
    endTime = `${match[1].padStart(2, "0")}:${match[2]}`;
  }

  let newLogLine = "";
  const categories = selectedJob.categories;

  if (categories.length === 0) {
    newLogLine = `- ${endTime} [${selectedJob.code}]`;
  } else {
    // 5. カテゴリ選択
    let selectedCategory = categories[0];
    if (categories.length > 1) {
      const pickedCategory = await pickFromList(
        app,
        categories,
        (c) => c,
        `[${selectedJob.code}] (${lastTime}〜${endTime}) カテゴリを選択`,
      );
      if (!pickedCategory) return;
      selectedCategory = pickedCategory;
    }

    // 6. コメント入力
    const comment = await promptText(app, {
      title: `[${selectedJob.code} / ${selectedCategory}] (${lastTime}〜${endTime}) 補足コメント`,
      placeholder: "作業内容の補足（空欄でも可）",
      initialValue: "",
    });
    if (comment === null) return;

    const trimmedComment = comment.trim();
    newLogLine = trimmedComment
      ? `- ${endTime} [${selectedJob.code}] [${selectedCategory}] ${trimmedComment}`
      : `- ${endTime} [${selectedJob.code}] [${selectedCategory}]`;
  }

  // 7. デイリーノートへ追記
  await appendLogToDailyNote(app, targetFile, settings.targetHeading, newLogLine);
  new Notice(`✅ 記録完了: ${lastTime} 〜 ${endTime} [${selectedJob.code}]`);
}
