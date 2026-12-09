/** 只有配置了问题平台的公开链接模板，工作台才提供跳转。 */
export function dtsTicketUrl(ticket: string): string | undefined {
  const template = import.meta.env.VITE_ISSUE_PORTAL_URL?.trim();
  if (!template?.includes("{ticket}")) return undefined;
  try {
    const url = new URL(template.replaceAll("{ticket}", encodeURIComponent(ticket)));
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch { /* 无有效链接时正常显示单号。 */ }
}
