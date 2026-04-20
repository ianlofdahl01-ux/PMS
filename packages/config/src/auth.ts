import crypto from "node:crypto";
import { appConfig } from "./index";
import type { UserRole } from "../../shared-contracts/src";

export const pharmacistCookieName = "pharmacy_pharmacist_session";

type SessionPayload = {
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  expiresAt: string;
};

type ProviderAccessPayload = {
  prescriptionId: string;
  recipientAddress: string;
  expiresAt: string;
};

function encode(value: string) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decode(value: string) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function sign(data: string) {
  return crypto
    .createHmac("sha256", appConfig.pharmacistSessionSecret)
    .update(data)
    .digest("base64url");
}

function signProviderAccess(data: string) {
  return crypto
    .createHmac("sha256", appConfig.providerStatusSecret)
    .update(data)
    .digest("base64url");
}

export function hashPassword(password: string) {
  return crypto.createHash("sha256").update(password).digest("hex");
}

export function createOneTimeToken() {
  return crypto.randomBytes(24).toString("base64url");
}

export function hashOneTimeToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function createSessionToken(input: {
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
}) {
  const payload: SessionPayload = {
    userId: input.userId,
    username: input.username,
    displayName: input.displayName,
    role: input.role,
    expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString()
  };

  const encodedPayload = encode(JSON.stringify(payload));
  const signature = sign(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string | undefined) {
  if (!token) {
    return null;
  }

  const [encodedPayload, signature] = token.split(".");

  if (!encodedPayload || !signature) {
    return null;
  }

  if (sign(encodedPayload) !== signature) {
    return null;
  }

  try {
    const payload = JSON.parse(decode(encodedPayload)) as SessionPayload;

    if (!["pharmacist", "admin"].includes(payload.role)) {
      return null;
    }

    if (Date.parse(payload.expiresAt) <= Date.now()) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

export function verifyPharmacistSessionToken(token: string | undefined) {
  const session = verifySessionToken(token);

  if (!session) {
    return null;
  }

  return session.role === "pharmacist" || session.role === "admin" ? session : null;
}

export function createProviderAccessToken(input: {
  prescriptionId: string;
  recipientAddress: string;
}) {
  const payload: ProviderAccessPayload = {
    prescriptionId: input.prescriptionId,
    recipientAddress: input.recipientAddress.trim().toLowerCase(),
    expiresAt: new Date(
      Date.now() + Math.max(1, appConfig.providerStatusLinkTtlHours) * 60 * 60 * 1000
    ).toISOString()
  };

  const encodedPayload = encode(JSON.stringify(payload));
  const signature = signProviderAccess(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

export function verifyProviderAccessToken(token: string | undefined) {
  if (!token) {
    return null;
  }

  const [encodedPayload, signature] = token.split(".");

  if (!encodedPayload || !signature) {
    return null;
  }

  if (signProviderAccess(encodedPayload) !== signature) {
    return null;
  }

  try {
    const payload = JSON.parse(decode(encodedPayload)) as ProviderAccessPayload;

    if (!payload.prescriptionId?.trim() || !payload.recipientAddress?.trim()) {
      return null;
    }

    if (Date.parse(payload.expiresAt) <= Date.now()) {
      return null;
    }

    return {
      prescriptionId: payload.prescriptionId,
      recipientAddress: payload.recipientAddress.trim().toLowerCase(),
      expiresAt: payload.expiresAt
    };
  } catch {
    return null;
  }
}
