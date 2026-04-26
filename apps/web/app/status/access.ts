import { cookies } from "next/headers";

const STATUS_ACCESS_COOKIE = "patient-status-access";
const STATUS_RECENT_COOKIE = "patient-status-recent";
const STATUS_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const STATUS_RECENT_LIMIT = 5;

type StatusAccessMap = Record<string, string>;

export type RecentPrescriptionLookup = {
  prescriptionId: string;
  patientName: string;
  medicationName: string;
  lastViewedAt: string;
};

function safeParseJson<T>(value: string | undefined, fallback: T): T {
  if (!value) {
    return fallback;
  }

  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export async function getStoredStatusAccess(prescriptionId: string) {
  const cookieStore = await cookies();
  const accessMap = safeParseJson<StatusAccessMap>(
    cookieStore.get(STATUS_ACCESS_COOKIE)?.value,
    {}
  );

  return accessMap[prescriptionId];
}

export async function getRecentPrescriptionLookups() {
  const cookieStore = await cookies();
  const recentLookups = safeParseJson<RecentPrescriptionLookup[]>(
    cookieStore.get(STATUS_RECENT_COOKIE)?.value,
    []
  );

  return recentLookups
    .filter((entry) => entry.prescriptionId && entry.patientName && entry.medicationName && entry.lastViewedAt)
    .slice(0, STATUS_RECENT_LIMIT);
}

export async function rememberPrescriptionLookup(input: {
  prescriptionId: string;
  dateOfBirth: string;
  patientName: string;
  medicationName: string;
}) {
  const cookieStore = await cookies();
  const accessMap = safeParseJson<StatusAccessMap>(
    cookieStore.get(STATUS_ACCESS_COOKIE)?.value,
    {}
  );
  accessMap[input.prescriptionId] = input.dateOfBirth;

  cookieStore.set(STATUS_ACCESS_COOKIE, JSON.stringify(accessMap), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: STATUS_COOKIE_MAX_AGE_SECONDS
  });

  const recentLookups = safeParseJson<RecentPrescriptionLookup[]>(
    cookieStore.get(STATUS_RECENT_COOKIE)?.value,
    []
  );
  const nextEntry: RecentPrescriptionLookup = {
    prescriptionId: input.prescriptionId,
    patientName: input.patientName,
    medicationName: input.medicationName,
    lastViewedAt: new Date().toISOString()
  };
  const nextRecentLookups = [
    nextEntry,
    ...recentLookups.filter((entry) => entry.prescriptionId !== input.prescriptionId)
  ].slice(0, STATUS_RECENT_LIMIT);

  cookieStore.set(STATUS_RECENT_COOKIE, JSON.stringify(nextRecentLookups), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: STATUS_COOKIE_MAX_AGE_SECONDS
  });
}

export async function hasStoredStatusAccess(prescriptionId: string) {
  return Boolean(await getStoredStatusAccess(prescriptionId));
}
