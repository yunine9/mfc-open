/** 网关按块缓存。只在它实际报告过缓存读取后解释明显的缺口。 */
export class CompactionCacheUsage {
  private cacheSeen = false;
  private previousInput = 0;
  private previousSentAt = 0;
  private sentAt = 0;
  private rewritten = false;
  private changedForRequest = false;
  private rewriteTurns: number[] = [];

  constructor(private log: (message: string) => void) {}

  historyChanged(): void {
    this.rewritten = true;
  }

  requestPrepared(turn: number, now = Date.now()): void {
    this.sentAt = now;
    if (this.rewritten) {
      this.rewriteTurns = this.rewriteTurns.filter(previous => turn - previous < 10);
      this.rewriteTurns.push(turn);
      if (this.rewriteTurns.length >= 3) {
        this.log("最近十轮内已有三次请求改写了历史前缀。");
        this.rewriteTurns = [];
      }
    }
    this.changedForRequest = this.rewritten;
    this.rewritten = false;
  }

  observe(input: number, cacheRead: number): void {
    if (input <= 0) return;
    this.cacheSeen ||= cacheRead > 0;
    const missing = Math.min(input, this.previousInput) - cacheRead;
    if (this.cacheSeen && missing > 1024) {
      const context = this.changedForRequest ? "本次请求前改写了历史"
        : this.sentAt - this.previousSentAt > 300_000 ? "两次请求间隔超过五分钟" : "原因待确认";
      this.log(`与上次输入重叠的估算范围内，约 ${missing} tokens 未命中缓存（${context}）。`);
    }
    this.previousInput = input;
    this.previousSentAt = this.sentAt;
  }
}
