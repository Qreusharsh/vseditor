import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";

import authConfig from "./auth.config";
import { db } from "./lib/db";

export const { auth, handlers, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(db),
  session: { strategy: "jwt" },
  pages: {
    signIn: "/auth/sign-in",
    error: "/auth/sign-in",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) {
        try {
          const existingUser = await db.user.findUnique({
            where: { id: user.id },
            select: { role: true },
          });
          if (existingUser) token.role = existingUser.role;
        } catch (error) {
          console.error("Failed to fetch user role in jwt callback:", error);
        }
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        if (token.sub) session.user.id = token.sub;
        if (token.role) session.user.role = token.role;
      }

      return session;
    },
  },
  ...authConfig,
});
