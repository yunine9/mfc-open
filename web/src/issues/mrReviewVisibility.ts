/** 只隐藏 #628 中没有文件和行号的两种自动报告。 */
export function isVisibleIssueMrReview(item: {
  external_review?: { discussion_id: string };
  author: string;
  file?: string | null;
  line?: number | null;
  note: string;
}): boolean {
  if (!item.external_review) return false;

  // CodeHub 的空文件名可能保存为字符串 "null"，也可能用导入时的默认名。
  const file = item.file?.trim();
  if ((file && file !== "null" && file !== "MR 检视报告") || (item.line ?? 0) > 0) return true;

  const [title, nextTitle] = item.note.trimStart().split(/\n\s*/, 2).map(line => line.trim());
  const automaticReport = (item.author === "p_maebaiyan" && title === "# 代码检视报告")
    || (item.author === "p_LightIDE" && title === "# 来自AI检视" && nextTitle === "# 代码评审总结报告");
  return !automaticReport;
}
