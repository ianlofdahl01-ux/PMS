import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { appConfig, dataPaths } from "../../../packages/config/src";
import { hashPassword } from "../../../packages/config/src/auth";
import { ensurePostgresSchema, getPostgresPool, isPostgresEnabled } from "../../../packages/config/src/postgres";
import type { UserRecord, WorkflowPermission, UserRole } from "../../../packages/shared-contracts/src";

async function ensureFile(filePath: string) {
  await mkdir(path.dirname(filePath), { recursive: true });

  try {
    await readFile(filePath, "utf8");
  } catch {
    await writeFile(filePath, "[]", "utf8");
  }
}

function defaultWorkflowPermissions(role: UserRole): WorkflowPermission[] {
  if (role === "admin") {
    return [
      "queue:view",
      "prescription:status:update",
      "audit:view",
      "events:view",
      "notifications:view",
      "users:manage"
    ];
  }

  return [
    "queue:view",
    "prescription:status:update",
    "audit:view",
    "events:view",
    "notifications:view"
  ];
}

function buildDefaultUser(): UserRecord {
  return {
    id: "user_default_pharmacist",
    username: appConfig.pharmacistUsername,
    displayName: appConfig.pharmacistDisplayName,
    role: "admin",
    passwordHash: hashPassword(appConfig.pharmacistPassword),
    status: "active",
    accessScope: "all",
    assignedPatientIds: [],
    workflowPermissions: defaultWorkflowPermissions("admin"),
    passwordConfiguredAt: new Date().toISOString(),
    createdAt: new Date().toISOString()
  };
}

async function ensureSeedUser(users: UserRecord[]) {
  if (users.some((user) => user.username === appConfig.pharmacistUsername)) {
    return users;
  }

  return [buildDefaultUser(), ...users];
}

function normalizeUserRecord(user: UserRecord): UserRecord {
  return {
    ...user,
    passwordHash: user.passwordHash ?? null,
    assignedPatientIds: Array.isArray(user.assignedPatientIds) ? user.assignedPatientIds : [],
    workflowPermissions: Array.isArray(user.workflowPermissions)
      ? user.workflowPermissions
      : defaultWorkflowPermissions(user.role)
  };
}

export async function readUsers(): Promise<UserRecord[]> {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    const pool = getPostgresPool();
    const existing = await pool.query(
      `SELECT id, username, display_name, role, password_hash, status, access_scope, assigned_patient_ids,
              workflow_permissions, invitation_token_hash, invitation_expires_at, invitation_token_preview,
              invited_at, password_reset_token_hash, password_reset_expires_at, password_reset_token_preview,
              password_configured_at, created_at
       FROM users
       ORDER BY created_at ASC`
    );

    if (existing.rowCount === 0) {
      const defaultUser = buildDefaultUser();
      await pool.query(
        `INSERT INTO users (id, username, display_name, role, password_hash, status, access_scope, assigned_patient_ids, workflow_permissions, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10)`,
        [
          defaultUser.id,
          defaultUser.username,
          defaultUser.displayName,
          defaultUser.role,
          defaultUser.passwordHash,
          defaultUser.status,
          defaultUser.accessScope,
          JSON.stringify(defaultUser.assignedPatientIds),
          JSON.stringify(defaultUser.workflowPermissions),
          defaultUser.createdAt
        ]
      );
    }

    const result = await pool.query(
      `SELECT id, username, display_name, role, password_hash, status, access_scope, assigned_patient_ids,
              workflow_permissions, invitation_token_hash, invitation_expires_at, invitation_token_preview,
              invited_at, password_reset_token_hash, password_reset_expires_at, password_reset_token_preview,
              password_configured_at, created_at
       FROM users
       ORDER BY created_at ASC`
    );

    return result.rows.map((row) => normalizeUserRecord({
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      passwordHash: row.password_hash ?? null,
      status: row.status,
      accessScope: row.access_scope,
      assignedPatientIds: Array.isArray(row.assigned_patient_ids) ? row.assigned_patient_ids : [],
      workflowPermissions: Array.isArray(row.workflow_permissions)
        ? row.workflow_permissions
        : defaultWorkflowPermissions(row.role),
      invitationTokenHash: row.invitation_token_hash ?? undefined,
      invitationExpiresAt:
        row.invitation_expires_at instanceof Date
          ? row.invitation_expires_at.toISOString()
          : row.invitation_expires_at ?? undefined,
      invitationTokenPreview: row.invitation_token_preview ?? undefined,
      invitedAt: row.invited_at instanceof Date ? row.invited_at.toISOString() : row.invited_at ?? undefined,
      passwordResetTokenHash: row.password_reset_token_hash ?? undefined,
      passwordResetExpiresAt:
        row.password_reset_expires_at instanceof Date
          ? row.password_reset_expires_at.toISOString()
          : row.password_reset_expires_at ?? undefined,
      passwordResetTokenPreview: row.password_reset_token_preview ?? undefined,
      passwordConfiguredAt:
        row.password_configured_at instanceof Date
          ? row.password_configured_at.toISOString()
          : row.password_configured_at ?? undefined,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at)
    }));
  }

  await ensureFile(dataPaths.users);
  const contents = await readFile(dataPaths.users, "utf8");
  const seeded = (await ensureSeedUser(JSON.parse(contents) as UserRecord[])).map(normalizeUserRecord);
  await writeFile(dataPaths.users, JSON.stringify(seeded, null, 2), "utf8");
  return seeded;
}

export async function writeUsers(users: UserRecord[]) {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    const pool = getPostgresPool();
    await pool.query("BEGIN");

    try {
      await pool.query("DELETE FROM users");

      for (const user of users) {
        await pool.query(
        `INSERT INTO users (
           id, username, display_name, role, password_hash, status, access_scope, assigned_patient_ids,
           workflow_permissions, invitation_token_hash, invitation_expires_at, invitation_token_preview,
           invited_at, password_reset_token_hash, password_reset_expires_at, password_reset_token_preview,
           password_configured_at, created_at
         )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
          [
            user.id,
            user.username,
            user.displayName,
            user.role,
            user.passwordHash,
            user.status,
            user.accessScope,
            JSON.stringify(user.assignedPatientIds),
            JSON.stringify(user.workflowPermissions),
            user.invitationTokenHash ?? null,
            user.invitationExpiresAt ?? null,
            user.invitationTokenPreview ?? null,
            user.invitedAt ?? null,
            user.passwordResetTokenHash ?? null,
            user.passwordResetExpiresAt ?? null,
            user.passwordResetTokenPreview ?? null,
            user.passwordConfiguredAt ?? null,
            user.createdAt
          ]
        );
      }

      await pool.query("COMMIT");
      return;
    } catch (error) {
      await pool.query("ROLLBACK");
      throw error;
    }
  }

  await ensureFile(dataPaths.users);
  await writeFile(dataPaths.users, JSON.stringify(users, null, 2), "utf8");
}
