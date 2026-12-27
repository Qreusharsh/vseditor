import React from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Chrome, Github } from "lucide-react";
import { signIn } from "@/auth";

const ERROR_MESSAGES: Record<string, string> = {
  OAuthAccountNotLinked:
    "An account with this email already exists using a different sign-in provider. Please sign in with the original provider.",
  OAuthCallbackError:
    "OAuth callback failed. Please check the provider callback URL and try again.",
  AccessDenied: "Access was denied by the authentication provider.",
  Configuration:
    "Authentication is temporarily misconfigured. Please check server logs.",
  MissingCSRF: "Session verification failed. Please refresh and try again.",
};

async function handleGoogleSignIn() {
  "use server";
  await signIn("google", { redirectTo: "/dashboard" });
}

async function handleGithubSignIn() {
  "use server";
  await signIn("github", { redirectTo: "/dashboard" });
}

const SignInFormClient = ({ error }: { error?: string }) => {
  const errorMessage = error
    ? ERROR_MESSAGES[error] ?? `Sign-in failed (${error}). Please try again.`
    : null;

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="space-y-1">
        <CardTitle className="text-2xl font-bold text-center">
          Sign In
        </CardTitle>
        <CardDescription className="text-center">
          Choose your preferred sign-in method
        </CardDescription>
      </CardHeader>

      <CardContent className="grid gap-4">
        {errorMessage && (
          <div
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive text-center"
          >
            {errorMessage}
          </div>
        )}
        <form action={handleGoogleSignIn}>
          <Button type="submit" variant={"outline"} className="w-full">
            <Chrome className="mr-2 h-4 w-4" />
            <span>Sign in with google</span>
          </Button>
        </form>
        <form action={handleGithubSignIn}>
          <Button type="submit" variant={"outline"} className="w-full">
            <Github className="mr-2 h-4 w-4" />
            <span>Sign in with github</span>
          </Button>
        </form>
      </CardContent>

      <CardFooter>
        <p className="text-sm text-center text-gray-500 dark:text-gray-400 w-full">
          By signing in, you agree to our{" "}
          <a href="#" className="underline hover:text-primary">
            Terms of Service
          </a>{" "}
          and{" "}
          <a href="#" className="underline hover:text-primary">
            Privacy Policy
          </a>
          .
        </p>
      </CardFooter>
    </Card>
  );
};

export default SignInFormClient;
