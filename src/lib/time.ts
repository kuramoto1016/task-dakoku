type Entry = { startedAt: Date; endedAt: Date | null };

/** 打刻の合計作業時間（分）。作業中の打刻は now までを数える */
export function totalWorkMinutes(entries: Entry[], now: Date = new Date()): number {
  const ms = entries.reduce(
    (sum, e) => sum + Math.max(0, (e.endedAt ?? now).getTime() - e.startedAt.getTime()),
    0,
  );
  return Math.floor(ms / 60000);
}

/** 分を「1時間23分」の形にする */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}分`;
  return m === 0 ? `${h}時間` : `${h}時間${m}分`;
}
