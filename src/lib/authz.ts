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
