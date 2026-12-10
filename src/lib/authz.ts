import type { Member } from "@prisma/client";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * 権限の確認。画面で隠すだけでなく、Server Action・APIのすべてでここを通す。
 * projectId などクライアントから来た値は信用せず、必ずDBの Member で役割を確かめる。
 */

export class AuthzError extends Error {}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthzError("ログインしてください。");
  return user;
}

export async function getMembership(projectId: string, userId: string): Promise<Member | null> {
  return prisma.member.findUnique({ where: { projectId_userId: { projectId, userId } } });
}

/** プロジェクトのメンバー（リーダー含む）でなければエラー */
export async function requireMember(projectId: string) {
  const user = await requireUser();
  // Server Action の引数は型どおりに届くとは限らない（直接呼べば何でも送れる）ので、文字列か確かめる
  if (typeof projectId !== "string") throw new AuthzError("このプロジェクトに参加していません。");
  const membership = await getMembership(projectId, user.id);
  if (!membership) throw new AuthzError("このプロジェクトに参加していません。");
  return { user, membership };
}

/** プロジェクトのリーダーでなければエラー */
export async function requireLeader(projectId: string) {
  const { user, membership } = await requireMember(projectId);
  if (membership.role !== "LEADER") throw new AuthzError("リーダーだけが操作できます。");
  return { user, membership };
}

/**
 * タスクが属するプロジェクトのメンバーでなければエラー。
 * 先にログインを確かめ、存在しないタスクと参加していないプロジェクトのタスクは同じ文言にする
 * （返答の違いから、他のプロジェクトのタスクIDが実在するかを探れないようにするため）。
 */
export async function requireTaskMember(taskId: string) {
  const user = await requireUser();
  const task =
    typeof taskId === "string"
      ? await prisma.task.findUnique({
          where: { id: taskId },
          select: { id: true, projectId: true, assigneeId: true, status: true },
        })
      : null;
  const membership = task ? await getMembership(task.projectId, user.id) : null;
  if (!task || !membership) throw new AuthzError("タスクが見つかりません。");
  return { user, membership, task };
}

/** タスクが属するプロジェクトのリーダーでなければエラー */
export async function requireTaskLeader(taskId: string) {
  const result = await requireTaskMember(taskId);
  if (result.membership.role !== "LEADER") throw new AuthzError("リーダーだけが操作できます。");
  return result;
}
