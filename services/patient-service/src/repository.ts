import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataPaths } from "../../../packages/config/src";
import { ensurePostgresSchema, getPostgresPool, isPostgresEnabled } from "../../../packages/config/src/postgres";
import type { PatientProfile } from "../../../packages/shared-contracts/src";

async function ensureFile(filePath: string) {
  await mkdir(path.dirname(filePath), { recursive: true });

  try {
    await readFile(filePath, "utf8");
  } catch {
    await writeFile(filePath, "[]", "utf8");
  }
}

export async function readPatients(): Promise<PatientProfile[]> {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    const result = await getPostgresPool().query(
      `SELECT id, first_name, last_name, email, phone, date_of_birth
       FROM patients
       ORDER BY last_name, first_name`
    );

    return result.rows.map((row) => ({
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      email: row.email,
      phone: row.phone,
      dateOfBirth: row.date_of_birth instanceof Date
        ? row.date_of_birth.toISOString().slice(0, 10)
        : String(row.date_of_birth)
    }));
  }

  await ensureFile(dataPaths.patients);
  const contents = await readFile(dataPaths.patients, "utf8");
  return JSON.parse(contents) as PatientProfile[];
}

export async function writePatients(patients: PatientProfile[]) {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    const pool = getPostgresPool();

    await pool.query("BEGIN");

    try {
      await pool.query("DELETE FROM patients");

      for (const patient of patients) {
        await pool.query(
          `INSERT INTO patients (id, first_name, last_name, email, phone, date_of_birth)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            patient.id,
            patient.firstName,
            patient.lastName,
            patient.email,
            patient.phone,
            patient.dateOfBirth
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

  await ensureFile(dataPaths.patients);
  await writeFile(dataPaths.patients, JSON.stringify(patients, null, 2), "utf8");
}
