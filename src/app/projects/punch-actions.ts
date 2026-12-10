"use server";

import { Prisma } from "@prisma/client";
import { refresh } from "next/cache";
import { AuthzError, requireMember } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import type { FormState } from "./actions";

export type PunchOp = "start" | "pause" | "complete";

class PunchError extends Error {}

/**
 * タスクに打刻する（着手・中断・完了）。
 * - 自分が担当のタスクにだけ打刻できる（リーダーも同じ）
 * - TimeEntry とタスクの更新は1つのトランザクションで行う
 * - 1人が同時に作業中にできるタスクは1つだけ（DBの部分ユニークインデックスでも防ぐ）
 */
export async function punchTask(taskId: string, op: PunchOp): Promise<FormState> {
  try {
    if (op !== "start" && op !== "pause" && op !== "complete") {
      return { error: "不正な操作です。" };
    }

    // taskId はクライアントから来るので、タスクの持ち主と担当を必ずDBで確かめる
    const task = await prisma.task.findUnique({
      where: { id: String(taskId) },
      select: { id: true, projectId: true, assigneeId: true, status: true },
    });
    if (!task) return { error: "タスクが見つかりません。" };
    const { user } = await requireMember(task.projectId);
    if (task.assigneeId !== user.id) {
      return { error: "自分が担当のタスクにだけ打刻できます。" };
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      // 作業中の打刻（endedAt が null）。部分ユニークインデックスにより1人1件まで
      const active = await tx.timeEntry.findFirst({ where: { userId: user.id, endedAt: null } });

      if (op === "start") {
        if (task.status === "DONE") throw new PunchError("完了したタスクには着手できません。");
        if (active?.taskId === task.id) throw new PunchError("このタスクはすでに作業中です。");
        if (active) {
          throw new PunchError("ほかのタスクを作業中です。先にそのタスクを中断か完了にしてください。");
        }
        await tx.timeEntry.create({ data: { taskId: task.id, userId: user.id, startedAt: now } });
        await tx.task.update({ where: { id: task.id }, data: { status: "IN_PROGRESS" } });
        return;
      }

      // 中断・完了：このタスクの作業中の打刻を閉じる
      const own = active?.taskId === task.id ? active : null;
      if (op === "pause" && !own) throw new PunchError("このタスクは作業中ではありません。");
      if (op === "complete" && task.status === "DONE") {
        throw new PunchError("このタスクはすでに完了しています。");
      }
      if (own) {
        // 開始より前の時刻にならないようにする（CHECK制約 TimeEntry_valid_range）
        const endedAt = now < own.startedAt ? own.startedAt : now;
        const closed = await tx.timeEntry.updateMany({
          where: { id: own.id, endedAt: null },
          data: { endedAt },
        });
        if (closed.count !== 1) throw new PunchError("打刻の状態が変わりました。画面を更新してください。");
      }
      await tx.task.update({
        where: { id: task.id },
        data:
          op === "pause"
            ? { status: "PAUSED" }
            : { status: "DONE", completedAt: now },
      });
    });

    refresh();
    return {
      message: { start: "着手しました。", pause: "中断しました。", complete: "完了にしました。" }[op],
    };
  } catch (e) {
    if (e instanceof PunchError || e instanceof AuthzError) return { error: e.message };
    // 同時に2回押した場合など、DBの部分ユニークインデックスで弾かれたとき
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { error: "ほかのタスクを作業中です。先にそのタスクを中断か完了にしてください。" };
    }
    throw e;
  }
}
