import type { Role } from "@prisma/client";

export function RoleBadge({ role }: { role: Role }) {
  return role === "LEADER" ? (
    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
      リーダー
    </span>
  ) : (
    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
      メンバー
    </span>
  );
}
