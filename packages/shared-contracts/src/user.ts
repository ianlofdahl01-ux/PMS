export type UserRole = "pharmacist" | "admin";
export type AccessScope = "all" | "assigned";
export type WorkflowPermission =
  | "queue:view"
  | "prescription:status:update"
  | "audit:view"
  | "events:view"
  | "notifications:view"
  | "users:manage";

export type UserRecord = {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  passwordHash: string | null;
  status: "invited" | "active" | "disabled";
  accessScope: AccessScope;
  assignedPatientIds: string[];
  workflowPermissions: WorkflowPermission[];
  invitationTokenHash?: string;
  invitationExpiresAt?: string;
  invitationTokenPreview?: string;
  invitedAt?: string;
  passwordResetTokenHash?: string;
  passwordResetExpiresAt?: string;
  passwordResetTokenPreview?: string;
  passwordConfiguredAt?: string;
  createdAt: string;
};

export type UserProfile = Omit<UserRecord, "passwordHash" | "invitationTokenHash" | "passwordResetTokenHash">;

export type CreateUserInput = {
  username: string;
  displayName: string;
  role: UserRole;
  password?: string;
  accessScope?: AccessScope;
  assignedPatientIds?: string[];
  workflowPermissions?: WorkflowPermission[];
};

export type InviteUserInput = {
  username: string;
  displayName: string;
  role: UserRole;
  accessScope?: AccessScope;
  assignedPatientIds?: string[];
  workflowPermissions?: WorkflowPermission[];
};

export type InvitationAcceptanceInput = {
  token: string;
  password: string;
};

export type PasswordResetRequestInput = {
  username: string;
};

export type PasswordResetInput = {
  token: string;
  password: string;
};

export type UpdateUserStatusInput = {
  status: "invited" | "active" | "disabled";
};

export type UpdateUserAccessInput = {
  accessScope: AccessScope;
  assignedPatientIds: string[];
  workflowPermissions: WorkflowPermission[];
};

export type InviteUserResult = {
  user: UserProfile;
  inviteUrl: string;
  expiresAt: string;
};

export type PasswordResetResult = {
  user: UserProfile;
  resetUrl: string;
  expiresAt: string;
};

export type UserTokenKind = "invitation" | "password_reset";
