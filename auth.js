import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "./lib/db/prisma.js";
import { authConfig } from "./auth.config";
import { resolveAuthSecret, isProductionRuntime, isNextBuildPhase } from "./lib/security/env.js";
import { checkRateLimit, getClientIp, RATE_LIMIT_POLICIES } from "./lib/security/rate-limit.js";

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  secret: resolveAuthSecret(),
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        if (isProductionRuntime() && !isNextBuildPhase()) {
          resolveAuthSecret();
        }
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const email = String(credentials.email).toLowerCase().trim();
        const ip = getClientIp(req);

        const [ipLimit, emailLimit] = await Promise.all([
          checkRateLimit(`login:ip:${ip}`, RATE_LIMIT_POLICIES.LOGIN),
          checkRateLimit(`login:email:${email}`, RATE_LIMIT_POLICIES.LOGIN),
        ]);

        if (!ipLimit.success || !emailLimit.success) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            passwordHash: true,
            tokenVersion: true,
          },
        });

        if (!user || !user.passwordHash) {
          return null;
        }

        const isValid = await bcrypt.compare(
          String(credentials.password),
          user.passwordHash
        );

        if (!isValid) {
          return null;
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          tokenVersion: user.tokenVersion ?? 1,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.tokenVersion = user.tokenVersion ?? 1;
        token.syncedAt = Date.now();
        token.invalidated = false;
        return token;
      }

      // Periodically sync role & tokenVersion from DB (5m TTL avoids duplicate DB hops alongside getCurrentUser)
      const shouldSync = !token?.syncedAt || Date.now() - Number(token.syncedAt) > 300000;
      if (token?.id && shouldSync) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: { id: token.id },
            select: { role: true, tokenVersion: true },
          });

          if (!dbUser || (token.tokenVersion && dbUser.tokenVersion !== token.tokenVersion)) {
            token.invalidated = true;
            token.role = null;
          } else {
            token.role = dbUser.role;
            token.tokenVersion = dbUser.tokenVersion;
            token.syncedAt = Date.now();
          }
        } catch {
          // Keep current claim on transient DB hiccup; RBAC layer re-validates on write actions
        }
      }
      return token;
    },
    session({ session, token }) {
      if (!token || token.invalidated || !token.role || !session?.user) {
        return null;
      }
      session.user.id = token.id;
      session.user.role = token.role;
      session.user.tokenVersion = token.tokenVersion ?? 1;
      return session;
    },
  },
});
