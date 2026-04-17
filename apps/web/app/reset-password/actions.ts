"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appConfig } from "../../../../packages/config/src";
import { pharmacistCookieName } from "../../../../packages/config/src/auth";

export async function requestPasswordResetAction(formData: FormData) {
  const username = formData.get("username");

  if (typeof username !== "string") {
    throw new Error("Missing username");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/auth/request-password-reset`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ username }),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error("Unable to request password reset");
  }

  redirect("/reset-password?requested=1");
}

export async function resetPasswordAction(formData: FormData) {
  const token = formData.get("token");
  const password = formData.get("password");

  if (typeof token !== "string" || typeof password !== "string") {
    redirect("/reset-password?error=missing_fields");
  }

  const normalizedPassword = password.trim();

  if (!normalizedPassword) {
    redirect(`/reset-password?token=${encodeURIComponent(token)}&error=missing_password`);
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/auth/reset-password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      token,
      password: normalizedPassword
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    redirect(`/reset-password?token=${encodeURIComponent(token)}&error=invalid_or_used`);
  }

  const result = (await response.json()) as { token: string };

  (await cookies()).set(pharmacistCookieName, result.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/"
  });

  redirect("/pharmacist");
}
