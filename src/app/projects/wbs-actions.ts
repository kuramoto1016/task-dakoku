"use server";

import { refresh } from "next/cache";
import { AuthzError, requireLeader } from "@/lib/authz";
import { dateOnly } from "@/lib/delay";
import { prisma } from "@/lib/prisma";
import type { FormState } from "./actions";

class WbsError extends Error {}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** 見積もりの上限（時間）。入力ミスで極端な値が入らないようにする */
const MAX_ESTIMATE_HOURS = 1000;

/** 日付の入力（"YYYY-MM-DD" か空）を、@db.Date に入れる値にする */
function parseDate(raw: string, label: string): Date | null {
  if (raw === "") return null;
  if (!DATE_RE.test(raw)) throw new WbsError(`${label}の形式が正しくありません。`);
  const d = new Date(`${raw}T00:00:00Z`);
  // 2026-02-31 のような存在しない日付を弾く
  if (Number.isNaN(d.getTime()) || dateOnly(d) !== raw) throw new WbsError("存在しない日付です。");
  return d;
}

/** 見積もりの入力（時間、小数可、空も可）を分にする */
function parseEstimate(raw: string): number | null {
  if (raw === "") return null;
  const hours = Number(raw);
  if (!Number.isFinite(hours) || hours < 0) throw new WbsError("見積もりは0以上の数で入力してください。");
  if (hours > MAX_ESTIMATE_HOURS) throw new WbsError(`見積もりは${MAX_ESTIMATE_HOURS}時間以内にしてください。`);
  return Math.round(hours * 60);
}

/**
 * WBSを変更する（親子関係・開始日・期限・担当・見積もり）。リーダーだけ。
 * 期限・担当・見積もりの変更は、同じトランザクションで TaskChange に記録する。
 */
export async function updateTask(taskId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  try {
    // taskId はクライアントから来るので、どのプロジェクトのタスクかをDBで確かめてから権限を見る
    const target = await prisma.task.findUnique({ where: { id: String(taskId) }, select: { projectId: true } });
    if (!target) return { error: "タスクが見つかりません。" };
    const { user } = await requireLeader(target.projectId);
    const projectId = target.projectId;

    const parentId = String(formData.get("parentId") ?? "") || null;
    const assigneeId = String(formData.get("assigneeId") ?? "") || null;
    const startDate = parseDate(String(formData.get("startDate") ?? "").trim(), "開始日");
    const dueDate = parseDate(String(formData.get("dueDate") ?? "").trim(), "期限");
    if (startDate && dueDate && startDate > dueDate) {
      return { error: "開始日は期限と同じ日か、それより前にしてください。" };
    }
    const estimateMinutes = parseEstimate(String(formData.get("estimateMinutes") ?? "").trim());

    const changed = await prisma.$transaction(async (tx) => {
      // 変更前の値はトランザクションの中で読み直す（履歴の oldValue を正しくするため）
      const task = await tx.task.findUniqueOrThrow({ where: { id: String(taskId) } });

      // 親：同じプロジェクトのタスクで、自分自身や自分の子孫ではないこと（ループを防ぐ）
      if (parentId !== null && parentId !== task.parentId) {
        if (parentId === task.id) throw new WbsError("自分自身を親にはできません。");
        const all = await tx.task.findMany({ where: { projectId }, select: { id: true, parentId: true } });
        const parentOf = new Map(all.map((t) => [t.id, t.parentId]));
        if (!parentOf.has(parentId)) throw new WbsError("親タスクが見つかりません。");
        for (let p: string | null = parentId, steps = 0; p !== null; p = parentOf.get(p) ?? null) {
          if (p === task.id) throw new WbsError("自分の子孫のタスクを親にはできません。");
          if (++steps > all.length) break;
        }
      }

      // 担当：このプロジェクトのメンバーであること
      if (assigneeId !== task.assigneeId) {
        if (assigneeId !== null) {
          const member = await tx.member.findUnique({
            where: { projectId_userId: { projectId, userId: assigneeId } },
          });
          if (!member) throw new WbsError("担当者はこのプロジェクトのメンバーから選んでください。");
        }
        // 作業中のまま担当を変えると、元の担当者が中断できなくなるので止める
        const active = await tx.timeEntry.findFirst({ where: { taskId: task.id, endedAt: null } });
        if (active) throw new WbsError("このタスクは作業中のため、担当を変えられません。先に中断してもらってください。");
      }

      const oldDue = task.dueDate ? dateOnly(task.dueDate) : null;
      const newDue = dueDate ? dateOnly(dueDate) : null;
      const changes = [
        { field: "dueDate", oldValue: oldDue, newValue: newDue },
        { field: "assigneeId", oldValue: task.assigneeId, newValue: assigneeId },
        {
          field: "estimateMinutes",
          oldValue: task.estimateMinutes === null ? null : String(task.estimateMinutes),
          newValue: estimateMinutes === null ? null : String(estimateMinutes),
        },
      ].filter((c) => c.oldValue !== c.newValue);
      // 親子関係と開始日の変更は、仕様どおり履歴には残さない
      const parentChanged = parentId !== task.parentId;
      const startChanged = (task.startDate ? dateOnly(task.startDate) : null) !== (startDate ? dateOnly(startDate) : null);
      if (changes.length === 0 && !parentChanged && !startChanged) return 0;

      await tx.task.update({
        where: { id: task.id },
        data: { parentId, assigneeId, startDate, dueDate, estimateMinutes },
      });
      if (changes.length > 0) {
        await tx.taskChange.createMany({
          data: changes.map((c) => ({ ...c, taskId: task.id, changedById: user.id })),
        });
      }
      return changes.length + (parentChanged ? 1 : 0) + (startChanged ? 1 : 0);
    });

    if (changed === 0) return { message: "変更はありませんでした。" };
    refresh();
    return { message: "保存しました。" };
  } catch (e) {
    if (e instanceof WbsError || e instanceof AuthzError) return { error: e.message };
    throw e;
  }
}
