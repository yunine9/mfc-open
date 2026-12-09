const WAIT_AFTER_THIRD_FAILURE_MS = [60_000, 300_000, 900_000];

export interface DeliveryQueryRetry {
  failures: number;
  nextAt: number;
}

export function nextDeliveryQueryRetry(previous: DeliveryQueryRetry | undefined, interval: number,
  deadline = Infinity): DeliveryQueryRetry {
  const failures = (previous?.failures ?? 0) + 1;
  const wait = failures < 3 ? interval : WAIT_AFTER_THIRD_FAILURE_MS[Math.min(failures - 3, 2)];
  return { failures, nextAt: Math.min(Date.now() + wait, deadline) };
}

export function deliveryQueryRetryNotice(label: string, retry?: DeliveryQueryRetry, deadline?: number): string | undefined {
  if (!retry || retry.failures < 3) return undefined;
  const expiresBeforeRetry = deadline !== undefined && deadline <= retry.nextAt;
  const nextAt = expiresBeforeRetry ? deadline : retry.nextAt;
  const seconds = Math.ceil((nextAt - Date.now()) / 1000);
  if (seconds <= 0) return expiresBeforeRetry ? `${label}受阻，本轮核验已到期` : `${label}受阻，正在重试`;
  const wait = seconds >= 60 ? `${Math.ceil(seconds / 60)} 分钟` : `${seconds} 秒`;
  return expiresBeforeRetry ? `${label}受阻，本轮核验将在 ${wait}后到期` : `${label}受阻，将于 ${wait}后重试`;
}
