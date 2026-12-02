import NextAuth from "next-auth";
import { authConfig } from "./auth.config";

export default NextAuth(authConfig).auth;

export const config = {
  matcher: [
    "/admin/:path*",
    "/admin",
    "/reviewer/:path*",
    "/submit/:path*",
    "/submit",
    "/dashboard/:path*",
    "/dashboard",
    "/settings/:path*",
    "/settings",
  ],
};
