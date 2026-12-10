import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user?: DefaultSession["user"] & {
      /** アプリの User.id */
      id: string;
      githubLogin: string;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    /** アプリの User.id */
    userId?: string;
    githubLogin?: string;
    /** GitHubのアクセストークン。サーバー側だけで使い、セッションには入れない */
    accessToken?: string;
  }
}
