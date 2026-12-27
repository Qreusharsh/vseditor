import SignInFormClient from "@/modules/auth/components/sign-in-form-client";
import Image from "next/image";
import React from "react";

const Page = async ({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) => {
  const params = await searchParams;
  const error = Array.isArray(params.error) ? params.error[0] : params.error;

  return (
    <>
      <Image
        src={"/login.svg"}
        alt="Login-Image"
        height={300}
        width={300}
        className="m-6 object-cover"
      />
      <SignInFormClient error={error} />
    </>
  );
};

export default Page;
