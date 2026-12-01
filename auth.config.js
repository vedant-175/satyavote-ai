export const authConfig = {
  trustHost: true,
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 24 * 60 * 60, // 24 hours
  },
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.tokenVersion = user.tokenVersion ?? 1;
      }
      return token;
    },
    session({ session, token }) {
      if (!token || token.invalidated || !token.role || !session.user) {
        return null;
      }
      session.user.id = token.id;
      session.user.role = token.role;
      session.user.tokenVersion = token.tokenVersion ?? 1;
      return session;
    },
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user?.id && !!auth?.user?.role;
      const role = auth?.user?.role;
      const { pathname } = nextUrl;

      // 1. Reviewer paths: require REVIEWER role
      if (pathname.startsWith("/reviewer")) {
        if (!isLoggedIn) return false;
        return role === "REVIEWER";
      }

      // 2. Profile settings: accessible to authenticated SUBMITTER and REVIEWER users
      if (pathname.startsWith("/settings")) {
        if (!isLoggedIn) return false;
        return role === "SUBMITTER" || role === "REVIEWER";
      }

      // 3. Citizen submitter paths: require authenticated SUBMITTER role
      if (pathname.startsWith("/submit") || pathname.startsWith("/dashboard")) {
        if (!isLoggedIn) return false;
        if (role === "REVIEWER") {
          return Response.redirect(new URL("/reviewer", nextUrl));
        }
        return role === "SUBMITTER";
      }

      return true;
    },
  },
  providers: [],
};
