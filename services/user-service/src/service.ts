import { createOneTimeToken, hashOneTimeToken, hashPassword } from "../../../packages/config/src/auth";
import { appConfig } from "../../../packages/config/src";
import type {
  AccessScope,
  CreateUserInput,
  InviteUserInput,
  InviteUserResult,
  InvitationAcceptanceInput,
  PasswordResetInput,
  PasswordResetRequestInput,
  PasswordResetResult,
  UpdateUserAccessInput,
  UserProfile,
  UserRecord,
  UserTokenKind,
  UserRole,
  WorkflowPermission
} from "../../../packages/shared-contracts/src";
import { readUsers, writeUsers } from "./repository";

function buildUserId() {
  return `user_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function toProfile(user: UserRecord) {
  const { passwordHash: _passwordHash, invitationTokenHash: _invitationTokenHash, passwordResetTokenHash: _passwordResetTokenHash, ...profile } = user;
  return profile satisfies UserProfile;
}

function buildExpiry(hours: number) {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

function buildInviteUrl(token: string) {
  return `${appConfig.webBaseUrl}/invite?token=${encodeURIComponent(token)}`;
}

function buildResetUrl(token: string) {
  return `${appConfig.webBaseUrl}/reset-password?token=${encodeURIComponent(token)}`;
}

export function listWorkflowPermissions(): WorkflowPermission[] {
  return [
    "queue:view",
    "prescription:status:update",
    "audit:view",
    "events:view",
    "notifications:view",
    "users:manage"
  ];
}

export function defaultWorkflowPermissions(role: UserRole): WorkflowPermission[] {
  return role === "admin"
    ? listWorkflowPermissions()
    : listWorkflowPermissions().filter((permission) => permission !== "users:manage");
}

function normalizeWorkflowPermissions(role: UserRole, permissions?: WorkflowPermission[]) {
  const allowed = new Set(listWorkflowPermissions());
  const requested = permissions?.filter((permission) => allowed.has(permission)) ?? [];
  const normalized = requested.length > 0 ? requested : defaultWorkflowPermissions(role);
  return Array.from(new Set(normalized));
}

export async function authenticateUser(username: string, password: string) {
  const users = await readUsers();
  const user = users.find((candidate) => candidate.username === username);

  if (!user || user.status !== "active") {
    return null;
  }

  if (!user.passwordHash || user.passwordHash !== hashPassword(password)) {
    return null;
  }

  return toProfile(user);
}

export async function getUserById(userId: string) {
  const users = await readUsers();
  const user = users.find((candidate) => candidate.id === userId);

  if (!user) {
    return null;
  }

  return toProfile(user);
}

export async function getUserByUsername(username: string) {
  const users = await readUsers();
  const user = users.find((candidate) => candidate.username === username);

  if (!user) {
    return null;
  }

  return toProfile(user);
}

export async function listUsers() {
  const users = await readUsers();
  return users.map(toProfile);
}

export async function createUser(input: CreateUserInput) {
  const users = await readUsers();

  if (users.some((user) => user.username === input.username)) {
    throw new Error("Username already exists");
  }

  const record: UserRecord = {
    id: buildUserId(),
    username: input.username.trim(),
    displayName: input.displayName.trim(),
    role: input.role,
    passwordHash: input.password ? hashPassword(input.password) : null,
    status: input.password ? "active" : "invited",
    accessScope: input.accessScope ?? (input.role === "admin" ? "all" : "assigned"),
    assignedPatientIds: input.assignedPatientIds ?? [],
    workflowPermissions: normalizeWorkflowPermissions(input.role, input.workflowPermissions),
    passwordConfiguredAt: input.password ? new Date().toISOString() : undefined,
    createdAt: new Date().toISOString()
  };

  await writeUsers([...users, record]);
  return toProfile(record);
}

export async function updateUserStatus(userId: string, status: "invited" | "active" | "disabled") {
  const users = await readUsers();
  const user = users.find((candidate) => candidate.id === userId);

  if (!user) {
    return null;
  }

  user.status = status;
  await writeUsers(users);
  return toProfile(user);
}

export function canAccessPatientData(
  user: Pick<UserProfile, "role" | "accessScope" | "assignedPatientIds">,
  patientId: string
) {
  if (user.role === "admin" || user.accessScope === "all") {
    return true;
  }

  return user.assignedPatientIds.includes(patientId);
}

export function hasWorkflowPermission(
  user: Pick<UserProfile, "role" | "workflowPermissions">,
  permission: WorkflowPermission
) {
  if (user.role === "admin") {
    return true;
  }

  return user.workflowPermissions.includes(permission);
}

export async function updateUserAccess(userId: string, input: UpdateUserAccessInput) {
  const users = await readUsers();
  const user = users.find((candidate) => candidate.id === userId);

  if (!user) {
    return null;
  }

  user.accessScope = input.accessScope;
  user.assignedPatientIds = input.assignedPatientIds;
  user.workflowPermissions = normalizeWorkflowPermissions(user.role, input.workflowPermissions);
  await writeUsers(users);
  return toProfile(user);
}

export async function inviteUser(input: InviteUserInput): Promise<InviteUserResult> {
  const users = await readUsers();
  const normalizedUsername = input.username.trim();
  const normalizedDisplayName = input.displayName.trim();
  const accessScope = input.accessScope ?? (input.role === "admin" ? "all" : "assigned");
  const assignedPatientIds = input.assignedPatientIds ?? [];
  const workflowPermissions = normalizeWorkflowPermissions(input.role, input.workflowPermissions);
  const existingUser = users.find((user) => user.username === normalizedUsername);

  if (existingUser) {
    if (existingUser.passwordHash || existingUser.status === "active") {
      throw new Error("Username already exists");
    }

    const token = createOneTimeToken();
    const expiresAt = buildExpiry(appConfig.invitationTtlHours);
    existingUser.displayName = normalizedDisplayName;
    existingUser.role = input.role;
    existingUser.status = "invited";
    existingUser.accessScope = accessScope;
    existingUser.assignedPatientIds = assignedPatientIds;
    existingUser.workflowPermissions = workflowPermissions;
    existingUser.invitationTokenHash = hashOneTimeToken(token);
    existingUser.invitationExpiresAt = expiresAt;
    existingUser.invitationTokenPreview = token;
    existingUser.invitedAt = new Date().toISOString();

    await writeUsers(users);

    return {
      user: toProfile(existingUser),
      inviteUrl: buildInviteUrl(token),
      expiresAt
    };
  }

  const token = createOneTimeToken();
  const expiresAt = buildExpiry(appConfig.invitationTtlHours);
  const now = new Date().toISOString();
  const record: UserRecord = {
    id: buildUserId(),
    username: normalizedUsername,
    displayName: normalizedDisplayName,
    role: input.role,
    passwordHash: null,
    status: "invited",
    accessScope,
    assignedPatientIds,
    workflowPermissions,
    invitationTokenHash: hashOneTimeToken(token),
    invitationExpiresAt: expiresAt,
    invitationTokenPreview: token,
    invitedAt: now,
    createdAt: now
  };

  await writeUsers([...users, record]);

  return {
    user: toProfile(record),
    inviteUrl: buildInviteUrl(token),
    expiresAt
  };
}

export async function regenerateInvitationForUser(userId: string): Promise<InviteUserResult | null> {
  const users = await readUsers();
  const user = users.find((candidate) => candidate.id === userId);

  if (!user) {
    return null;
  }

  const token = createOneTimeToken();
  const expiresAt = buildExpiry(appConfig.invitationTtlHours);
  if (!user.passwordHash) {
    user.status = "invited";
  }
  user.invitationTokenHash = hashOneTimeToken(token);
  user.invitationExpiresAt = expiresAt;
  user.invitationTokenPreview = token;
  user.invitedAt = new Date().toISOString();
  await writeUsers(users);

  return {
    user: toProfile(user),
    inviteUrl: buildInviteUrl(token),
    expiresAt
  };
}

export async function acceptInvitation(input: InvitationAcceptanceInput) {
  const users = await readUsers();
  const hashedToken = hashOneTimeToken(input.token);
  const user = users.find(
    (candidate) =>
      candidate.invitationTokenHash === hashedToken &&
      candidate.invitationExpiresAt &&
      Date.parse(candidate.invitationExpiresAt) > Date.now()
  );

  if (!user) {
    return null;
  }

  user.passwordHash = hashPassword(input.password);
  user.passwordConfiguredAt = new Date().toISOString();
  user.status = "active";
  user.invitationTokenHash = undefined;
  user.invitationExpiresAt = undefined;
  user.invitationTokenPreview = undefined;
  await writeUsers(users);
  return toProfile(user);
}

export async function createPasswordResetForUser(userId: string): Promise<PasswordResetResult | null> {
  const users = await readUsers();
  const user = users.find((candidate) => candidate.id === userId);

  if (!user || !user.passwordHash || user.status === "disabled") {
    return null;
  }

  const token = createOneTimeToken();
  const expiresAt = buildExpiry(appConfig.passwordResetTtlHours);
  user.passwordResetTokenHash = hashOneTimeToken(token);
  user.passwordResetExpiresAt = expiresAt;
  user.passwordResetTokenPreview = token;
  await writeUsers(users);

  return {
    user: toProfile(user),
    resetUrl: buildResetUrl(token),
    expiresAt
  };
}

export async function requestPasswordReset(
  input: PasswordResetRequestInput
): Promise<PasswordResetResult | null> {
  const users = await readUsers();
  const user = users.find((candidate) => candidate.username === input.username.trim());

  if (!user || user.status === "disabled" || !user.passwordHash) {
    return null;
  }

  return createPasswordResetForUser(user.id);
}

export async function resetPassword(input: PasswordResetInput) {
  const users = await readUsers();
  const hashedToken = hashOneTimeToken(input.token);
  const user = users.find(
    (candidate) =>
      candidate.passwordResetTokenHash === hashedToken &&
      candidate.passwordResetExpiresAt &&
      Date.parse(candidate.passwordResetExpiresAt) > Date.now()
  );

  if (!user) {
    return null;
  }

  user.passwordHash = hashPassword(input.password);
  user.passwordConfiguredAt = new Date().toISOString();
  user.status = "active";
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  user.passwordResetTokenPreview = undefined;
  await writeUsers(users);
  return toProfile(user);
}

export async function revokeUserToken(userId: string, tokenKind: UserTokenKind) {
  const users = await readUsers();
  const user = users.find((candidate) => candidate.id === userId);

  if (!user) {
    return null;
  }

  if (tokenKind === "invitation") {
    user.invitationTokenHash = undefined;
    user.invitationExpiresAt = undefined;
    user.invitationTokenPreview = undefined;
  } else {
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    user.passwordResetTokenPreview = undefined;
  }

  await writeUsers(users);
  return toProfile(user);
}
