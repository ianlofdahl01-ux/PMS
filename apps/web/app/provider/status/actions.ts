"use server";

import { redirect } from "next/navigation";
import { appConfig } from "../../../../../packages/config/src";

function buildProviderStatusHref(token: string, options?: {
  updated?: boolean;
  error?: string;
}) {
  const searchParams = new URLSearchParams({
    token
  });

  if (options?.updated) {
    searchParams.set("updated", "1");
  }

  if (options?.error) {
    searchParams.set("error", options.error);
  }

  return `/provider/status?${searchParams.toString()}`;
}

async function readActionErrorDetail(response: Response, fallback: string) {
  try {
    const payload = (await response.json()) as { error?: string; errors?: string[] };

    if (typeof payload.error === "string" && payload.error.trim()) {
      return payload.error.trim();
    }

    if (Array.isArray(payload.errors) && payload.errors.length > 0) {
      return payload.errors.join(" ");
    }
  } catch {
    // ignore JSON parse failures and fall back below
  }

  return fallback;
}

export async function submitProviderUpdate(formData: FormData) {
  const token = formData.get("token");
  const message = formData.get("message");

  if (typeof token !== "string" || !token.trim()) {
    redirect("/provider/status?error=Open+this+page+from+the+secure+provider+link.");
  }

  if (typeof message !== "string" || !message.trim()) {
    redirect(
      buildProviderStatusHref(token.trim(), {
        error: "Enter an update before sending it to the pharmacy team."
      })
    );
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/provider-prescriptions/respond`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      token: token.trim(),
      message: message.trim()
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    const detail = await readActionErrorDetail(
      response,
      "Your update could not be sent right now."
    );
    redirect(
      buildProviderStatusHref(token.trim(), {
        error: detail
      })
    );
  }

  redirect(
    buildProviderStatusHref(token.trim(), {
      updated: true
    })
  );
}
