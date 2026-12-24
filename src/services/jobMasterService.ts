import type { App } from "obsidian";
import type { JobMaster, JobMasterMap } from "../core/types";

export function isExcludedTemplate(
  filePath: string,
  excludeTemplatesPath: string,
): boolean {
  const normalized = filePath.toLowerCase();
  const patterns = excludeTemplatesPath
    .split(",")
    .map((p) => p.trim().replace(/^\/+|\/+$/g, "").toLowerCase())
    .filter((p) => p.length > 0);

  if (patterns.length === 0) return false;

  return patterns.some(
    (pattern) =>
      normalized === pattern ||
      normalized.startsWith(`${pattern}/`) ||
      normalized.includes(`/${pattern}/`),
  );
}

export function getActiveJobMasters(
  app: App,
  excludeTemplatesPath: string,
): JobMaster[] {
  const jobList: JobMaster[] = [];

  for (const file of app.vault.getMarkdownFiles()) {
    if (isExcludedTemplate(file.path, excludeTemplatesPath)) continue;
    const fm = app.metadataCache.getFileCache(file)?.frontmatter;
    if (fm && fm.job_code && fm.active !== false) {
      const code = String(fm.job_code);
      const label = fm.job_label
        ? String(fm.job_label)
        : `${code}: ${file.basename}`;
      const categories = Array.isArray(fm.categories)
        ? fm.categories.map((c: unknown) => String(c))
        : [];
      const order =
        typeof fm.order === "number" && Number.isFinite(fm.order)
          ? fm.order
          : 999;

      jobList.push({
        code,
        label,
        categories,
        order,
        active: true,
        filePath: file.path,
      });
    }
  }

  jobList.sort((a, b) => a.order - b.order || a.code.localeCompare(b.code));
  return jobList;
}

export function getJobMasterMap(
  app: App,
  excludeTemplatesPath: string,
): JobMasterMap {
  const map: JobMasterMap = {};

  for (const file of app.vault.getMarkdownFiles()) {
    if (isExcludedTemplate(file.path, excludeTemplatesPath)) continue;
    const fm = app.metadataCache.getFileCache(file)?.frontmatter;
    if (fm && fm.job_code) {
      const code = String(fm.job_code);
      map[code] = fm.job_label
        ? String(fm.job_label)
        : `${code}: ${file.basename}`;
    }
  }

  return map;
}
