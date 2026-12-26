export const publicRoutes: string[] = ["/", "/api/health"];

export const protectedRoutes: string[] = [
  "/dashboard",
  "/playgrounds",
  "/settings",
  "/playground",
];

export const authRoutes: string[] = ["/auth/sign-in"];

export const apiAuthPrefix: string = "/api/auth";

export const DEFAULT_LOGIN_REDIRECT = "/dashboard";
