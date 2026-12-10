"use server";

import { Prisma } from "@prisma/client";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { AuthzError, requireLeader, requireUser } from "@/lib/authz";
import { fetchAllIssues, fetchGitHubUser, fetchRepo, GitHubApiError } from "@/lib/github";
import { prisma } from "@/lib/prisma";

export type FormState = { error?: string; message?: string };

// GitHubのユーザー名・リポジトリ名に使える文字
const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const REPO_PART_RE = /^[A-Za-z0-9._-]{1,100}$/;

/** "owner/name" または "https://github.com/owner/name" を分解する */
function parseRepo(input: string): { owner: string; name: string } | null {
  const path = input
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
  const [owner, name, ...rest] = path.split("/");
  if (rest.length > 0 || !owner || !name) return null;
  if (!LOGIN_RE.test(owner) || !REPO_PART_RE.test(name)) return null;
  return { owner, name };
}

function toFormError(e: unknown): FormState {
  if (e instanceof AuthzError || e instanceof GitHubApiError) return { error: e.message };
  throw e;
}

/** プロジェクトを作成し、作成者をリーダーにする */
export async function createProject(_prev: FormState, formData: FormData): Promise<FormState> {
  let projectId: string;
  try {
    const user = await requireUser();

    const name = String(formData.get("name") ?? "").trim();
    if (!name) return { error: "プロジェクト名を入力してください。" };
    if (name.length > 100) return { error: "プロジェクト名は100文字以内にしてください。" };

    const parsed = parseRepo(String(formData.get("repo") ?? ""));
    if (!parsed) return { error: "リポジトリは「owner/name」の形で入力してください。" };

    const repo = await fetchRepo(parsed.owner, parsed.name);
    if (!repo) {
      return { error: `リポジトリ ${parsed.owner}/${parsed.name} が見つからないか、見る権限がありません。` };
    }

    // プロジェクトとリーダーの Member を1つのトランザクションで作る
    const project = await prisma.project.create({
      data: {
        name,
        repoOwner: repo.owner,
        repoName: repo.name,
        members: { create: { userId: user.id, role: "LEADER" } },
      },
    });
    projectId = project.id;
  } catch (e) {
    return toFormError(e);
  }
  // redirect は例外で処理を中断するので try の外で呼ぶ
  redirect(`/projects/${projectId}`);
}

/** リーダーがGitHubユーザー名でメンバーを追加する */
export async function addMember(
  projectId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    // projectId はクライアントから来るので、ここで必ずリーダーか確かめる
    await requireLeader(projectId);

    const login = String(formData.get("login") ?? "").trim().replace(/^@/, "");
    if (!LOGIN_RE.test(login)) return { error: "GitHubのユーザー名を正しく入力してください。" };

    const gh = await fetchGitHubUser(login);
    if (!gh) return { error: `GitHubユーザー ${login} が見つかりません。` };
    if (gh.type !== "User") return { error: `${gh.login} は個人のアカウントではないため追加できません。` };

    // ユーザー名は変わることがあるので、変わらない githubId で照合する
    const target = await prisma.user.upsert({
      where: { githubId: gh.id },
      update: { githubLogin: gh.login, avatarUrl: gh.avatarUrl },
      create: {
        githubId: gh.id,
        githubLogin: gh.login,
        name: gh.name,
        avatarUrl: gh.avatarUrl,
      },
    });

    try {
      await prisma.member.create({ data: { projectId, userId: target.id, role: "MEMBER" } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        return { error: `${gh.login} はすでにこのプロジェクトのメンバーです。` };
      }
      throw e;
    }

    refresh();
    return { message: `${gh.login} をメンバーに追加しました。` };
  } catch (e) {
    return toFormError(e);
  }
}

/**
 * リーダーがGitHubのIssueをタスクとして取り込む。
 * - projectId + issueNumber で照合し、重複させない
 * - 初回：閉じたIssueは DONE にし、担当者がメンバーにいれば設定する
 * - 2回目以降：タイトルだけ更新し、アプリで変えた期限・担当・見積もり・状態は上書きしない
 */
export async function importIssues(projectId: string): Promise<FormState> {
  try {
    await requireLeader(projectId);

    const project = await prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      include: { members: { include: { user: { select: { id: true, githubId: true } } } } },
    });
    const { issues, pullRequestCount } = await fetchAllIssues(project.repoOwner, project.repoName);

    // GitHubの担当者（githubId）→ このプロジェクトのメンバーの User.id
    const memberByGithubId = new Map(project.members.map((m) => [m.user.githubId, m.user.id]));

    const existing = await prisma.task.findMany({
      where: { projectId, issueNumber: { not: null } },
      select: { id: true, issueNumber: true, title: true },
    });
    const existingByNumber = new Map(existing.map((t) => [t.issueNumber, t]));

    const toCreate = issues.filter((i) => !existingByNumber.has(i.number));
    const toRename = issues.flatMap((i) => {
      const t = existingByNumber.get(i.number);
      return t && t.title !== i.title ? [{ id: t.id, title: i.title }] : [];
    });

    await prisma.$transaction([
      prisma.task.createMany({
        data: toCreate.map((i) => ({
          projectId,
          issueNumber: i.number,
          title: i.title,
          status: i.closed ? ("DONE" as const) : ("TODO" as const),
          completedAt: i.closed ? i.closedAt : null,
          assigneeId: i.assigneeIds.map((id) => memberByGithubId.get(id)).find(Boolean) ?? null,
          sortOrder: i.number,
        })),
        // 同時に2回押されても、@@unique([projectId, issueNumber]) で重複を防ぐ
        skipDuplicates: true,
      }),
      ...toRename.map((t) =>
        prisma.task.update({ where: { id: t.id }, data: { title: t.title } }),
      ),
    ]);

    refresh();
    return {
      message:
        `取り込みました：新規 ${toCreate.length}件、タイトル更新 ${toRename.length}件` +
        `（Issue ${issues.length}件を確認、Pull Request ${pullRequestCount}件は除外）`,
    };
  } catch (e) {
    return toFormError(e);
  }
}
