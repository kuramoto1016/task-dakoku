import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import { decode } from "next-auth/jwt";
import { cookies } from "next/headers";
import GitHubProvider, { type GithubProfile } from "next-auth/providers/github";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";

export const authOptions: NextAuthOptions = {
  // DBアダプタは使わず、JWTセッションにする（Account/Sessionテーブルは持たない）
  session: { strategy: "jwt" },
  providers: [
    GitHubProvider({
      clientId: process.env.GITHUB_ID ?? "",
      clientSecret: process.env.GITHUB_SECRET ?? "",
    }),
  ],
  callbacks: {
    async jwt({ token, account, profile }) {
      // ログインした直後だけ account と profile が渡される
      if (account?.provider === "github" && profile) {
        const gh = profile as GithubProfile;
        const data = {
          githubLogin: gh.login,
          name: gh.name ?? null,
          avatarUrl: gh.avatar_url ?? null,
        };
        // ユーザー名は変わることがあるので、変わらない githubId で照合する
        const user = await prisma.user.upsert({
          where: { githubId: String(gh.id) },
          update: data,
          create: { githubId: String(gh.id), ...data },
        });
        token.userId = user.id;
        token.githubLogin = user.githubLogin;
        // GitHub APIをログインした人の権限で呼ぶために保持する。
        // JWTは暗号化されてCookieに入り、session() でクライアントに渡すことはしない
        token.accessToken = account.access_token;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.userId) {
        session.user.id = token.userId;
        session.user.githubLogin = token.githubLogin ?? "";
      }
      return session;
    },
  },
};

export type CurrentUser = {
  id: string;
  githubLogin: string;
  name: string | null;
  avatarUrl: string | null;
};

/**
 * ログイン中のユーザーをDBから取得する。未ログイン、またはDBにいない場合は null。
 * 権限の確認は必ずこの関数の結果を使い、クライアントから送られたIDを信用しない。
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  // getServerSession は内部で乱数（CSRFトークン）を作るため、先にリクエスト時の処理だと宣言する。
  // これがないと Partial Prefetching の事前レンダリングでエラーになる
  await connection();
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return null;

  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, githubLogin: true, name: true, avatarUrl: true },
  });
}

/**
 * ログイン中のユーザーのGitHubアクセストークンを、サーバー側だけで取り出す。
 * この変更より前にログインしたセッションには入っていないので、その場合は null。
 */
export async function getGitHubAccessToken(): Promise<string | null> {
  // NextAuth v4 は NEXTAUTH_URL が https のとき __Secure- 付きのCookie名を使う
  const secure = (process.env.NEXTAUTH_URL ?? "").startsWith("https://");
  const name = `${secure ? "__Secure-" : ""}next-auth.session-token`;
  const raw = (await cookies()).get(name)?.value;
  if (!raw || !process.env.NEXTAUTH_SECRET) return null;

  const token = await decode({ token: raw, secret: process.env.NEXTAUTH_SECRET });
  return token?.accessToken ?? null;
}
