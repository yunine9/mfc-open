/** 拒绝部署方配置为仅供网页或 API 使用的域名。实际可达性由 Git 检查。 */
export function assertRepositoryCloneAddress(repository: string): void {
  if (!/^https?:\/\//i.test(repository)) return;
  const url = new URL(repository);
  const normalizeHostname = (host: string) => host.trim().toLowerCase().replace(/\.$/, "");
  const webHosts = (process.env.MFC_GIT_WEB_HOSTS ?? "").split(",").map(normalizeHostname);
  if (webHosts.includes(normalizeHostname(url.hostname))) {
    throw new Error("填写的是网页/API 地址，不能作为 Git 克隆地址。"
      + "请打开该仓库的“克隆/下载 → HTTPS”，复制完整克隆地址后重试。");
  }
}

export function validateRepositoryAddress(candidate: string): void {
  if (/\s/.test(candidate)) {
    throw new Error("代码仓地址不能含空白字符");
  }
  if (!candidate || candidate.startsWith("-") || /[\0\r\n]/.test(candidate)) {
    throw new Error("代码仓地址不能含控制字符或以 - 开头");
  }
  if (/^(?:ssh:\/\/|git\+ssh:\/\/|[\w.-]+@[\w.-]+:)/i.test(candidate)) {
    throw new Error(
      `代码仓请填 HTTPS 地址(收到 SSH 形式: ${candidate})。`
      + `宿主推送与 MR 用个人令牌走 HTTPS,SSH 没有可用凭据,`
      + `会在交付推送时 Permission denied`);
  }
  if (/^https?:\/\//i.test(candidate)) {
    const parsed = new URL(candidate);
    if (parsed.username || parsed.password) {
      throw new Error("代码仓 URL 不许携带账号密码。请通过独立凭据配置 Git 鉴权。");
    }
    assertRepositoryCloneAddress(candidate);
  }
}
