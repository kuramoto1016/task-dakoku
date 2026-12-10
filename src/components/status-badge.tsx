import type { TaskStatus } from "@prisma/client";

const STYLES: Record<TaskStatus, { label: string; className: string }> = {
  TODO: { label: "未着手", className: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300" },
  IN_PROGRESS: { label: "作業中", className: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300" },
  PAUSED: { label: "中断", className: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
  DONE: { label: "完了", className: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300" },
};

export function StatusBadge({ status }: { status: TaskStatus }) {
  const s = STYLES[status];
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${s.className}`}>{s.label}</span>
  );
}
