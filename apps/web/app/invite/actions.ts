"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appConfig } from "../../../../packages/config/src";
import { pharmacistCookieName } from "../../../../packages/config/src/auth";

export async function acceptInvitationAction(formData: FormData) {
  const token = formData.get("token");
  const password = formData.get("password");

  if (typeof token !== "string" || typeof password !== "string") {
    redirect("/invite?error=missing_fields");
  }

  const normalizedPassword = password.trim();

  if (!normalizedPassword) {
    redirect(`/invite?token=${encodeURIComponent(token)}&error=missing_password`);
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/auth/accept-invitation`, {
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
    redirect(`/invite?error=invalid_or_used&token=${encodeURIComponent(token)}`);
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
