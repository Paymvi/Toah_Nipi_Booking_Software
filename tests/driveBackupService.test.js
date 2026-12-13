import assert from "node:assert/strict";
import test from "node:test";

import { backupTakenAt, getDriveBackupConfig, isDriveAuthError, pickDriveBackups } from "../src/services/driveBackupService.js";

test("backupTakenAt reads the time from the backup file name only", () => {
  assert.equal(backupTakenAt("toah-nipi-backup-2026-12-03T05-00-07Z.json"), "2026-12-03T05:00:07Z");
  assert.equal(backupTakenAt("toah-nipi-backup-2026-12-03.json"), null);
  assert.equal(backupTakenAt("notes.txt"), null);
});

test("pickDriveBackups keeps backups in the period, once per name, oldest first", () => {
  const files = [
    { id: "w", name: "toah-nipi-backup-2026-12-03T05-00-00Z.json" }, // weekly copy of the daily file below
    { id: "d3", name: "toah-nipi-backup-2026-12-03T05-00-00Z.json" },
    { id: "d1", name: "toah-nipi-backup-2026-12-01T05-00-00Z.json" },
    { id: "old", name: "toah-nipi-backup-2026-11-01T05-00-00Z.json" },
    { id: "x", name: "readme.txt" },
  ];

  assert.deepEqual(pickDriveBackups(files, "2026-11-15T00:00:00Z").map((f) => f.id), ["d1", "w"]);
  assert.deepEqual(pickDriveBackups(files).map((f) => f.id), ["old", "d1", "w"]);
});

test("getDriveBackupConfig needs both the client ID and at least one folder", () => {
  assert.equal(getDriveBackupConfig({}).isConfigured, false);
  assert.equal(getDriveBackupConfig({ VITE_GOOGLE_CLIENT_ID: "id" }).isConfigured, false);
  assert.deepEqual(
    getDriveBackupConfig({ VITE_GOOGLE_CLIENT_ID: "id", VITE_GOOGLE_DRIVE_BACKUP_FOLDER_IDS: " a, ,b " }),
    { clientId: "id", folderIds: ["a", "b"], isConfigured: true }
  );
});

test("isDriveAuthError marks only refused sign-ins", () => {
  assert.equal(isDriveAuthError(Object.assign(new Error(), { status: 401 })), true);
  assert.equal(isDriveAuthError(Object.assign(new Error(), { status: 403 })), true);
  assert.equal(isDriveAuthError(Object.assign(new Error(), { status: 500 })), false);
  assert.equal(isDriveAuthError(new Error("network")), false);
});
