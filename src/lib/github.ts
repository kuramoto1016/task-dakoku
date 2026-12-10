import { Octokit, RequestError } from "octokit";
import { getGitHubAccessToken } from "@/lib/auth";

const USER_AGENT = "task-dakoku";

/**
 * GitHub APIを呼ぶ。ログイン中のユーザーのトークンがあればそれを使い、
 * トークンが無効（期限切れなど）で 401 になったときは、トークンなしで呼び直す。
 * GitHub OAuth App のトークンは初期設定で約8時間で切れるため、この呼び直しが必要。
 * 公開リポジトリと公開ユーザー情報だけを扱うので、トークンなしでも結果は変わらない。
 */
export async function callGitHub<T>(fn: (octokit: Octokit) => Promise<T>): Promise<T> {
  const token = await getGitHubAccessToken();
  if (token) {
    try {
      return await fn(new Octokit({ auth: token, userAgent: USER_AGENT }));
    } catch (e) {
      if (!(e instanceof RequestError && e.status === 401)) throw e;
      console.warn("[github] トークンが無効なため、トークンなしで呼び直します");
    }
  }
  return fn(new Octokit({ userAgent: USER_AGENT }));
}

export class GitHubApiError extends Error {}

function toApiError(e: unknown): GitHubApiError {
  // 画面には短い文言だけ出し、原因はサーバーのログで追えるようにする
  console.error("[github]", e instanceof RequestError ? `${e.status} ${e.message}` : e);
  if (e instanceof RequestError && (e.status === 403 || e.status === 429)) {
    return new GitHubApiError(
      "GitHub APIの利用制限に達しました。少し待つか、ログインし直してから試してください。",
    );
  }
  return new GitHubApiError("GitHub APIの呼び出しに失敗しました。");
}

export type GitHubUser = {
  /** 変わらないID。DBの githubId に合わせて文字列にする */
  id: string;
  login: string;
  name: string | null;
  avatarUrl: string;
  type: string;
};

/** GitHubユーザーを取得する。存在しなければ null */
export async function fetchGitHubUser(login: string): Promise<GitHubUser | null> {
  try {
    const { data } = await callGitHub((o) => o.rest.users.getByUsername({ username: login }));
    return {
      id: String(data.id),
      login: data.login,
      name: data.name ?? null,
      avatarUrl: data.avatar_url,
      type: data.type,
    };
  } catch (e) {
    if (e instanceof RequestError && e.status === 404) return null;
    throw toApiError(e);
  }
}

export type GitHubIssue = {
  number: number;
  title: string;
  closed: boolean;
  closedAt: Date | null;
  /** 担当者の変わらないID（DBの githubId と同じ文字列） */
  assigneeIds: string[];
};

/**
 * リポジトリのIssueを、開いているもの・閉じたものの両方、ページ送りで全件取得する。
 * GitHubのIssue APIはPull Requestも返すので、ここで除外する。
 */
export async function fetchAllIssues(
  owner: string,
  repo: string,
): Promise<{ issues: GitHubIssue[]; pullRequestCount: number }> {
  try {
    const items = await callGitHub((o) =>
      o.paginate(o.rest.issues.listForRepo, { owner, repo, state: "all", per_page: 100 }),
    );
    const issues = items.filter((i) => !i.pull_request);
    return {
      pullRequestCount: items.length - issues.length,
      issues: issues.map((i) => ({
        number: i.number,
        title: i.title,
        closed: i.state === "closed",
        closedAt: i.closed_at ? new Date(i.closed_at) : null,
        assigneeIds: (i.assignees ?? (i.assignee ? [i.assignee] : [])).map((a) => String(a.id)),
      })),
    };
  } catch (e) {
    throw toApiError(e);
  }
}

/** リポジトリを取得し、正式な owner/name を返す。存在しない・見られなければ null */
export async function fetchRepo(
  owner: string,
  name: string,
): Promise<{ owner: string; name: string } | null> {
  try {
    const { data } = await callGitHub((o) => o.rest.repos.get({ owner, repo: name }));
    return { owner: data.owner.login, name: data.name };
  } catch (e) {
    if (e instanceof RequestError && e.status === 404) return null;
    throw toApiError(e);
  }
}
