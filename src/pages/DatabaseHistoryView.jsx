/*
  Database History (Dev Mode only). Loads the scheduled backups from Google
  Drive (or backup files picked by hand) and lists what changed in bookings
  between each pair of neighbouring backups.
*/

import { useRef, useState } from "react";
import { FaHistory } from "react-icons/fa";

import { getBackupSection, validateBackupShape, verifyBackupIntegrity } from "../utils/backupFormat.js";
import { buildBackupTimeline } from "../utils/backupTimeline.js";
import {
  downloadDriveFile,
  getDriveBackupConfig,
  isDriveAuthError,
  listDriveBackups,
  pickDriveBackups,
  requestDriveToken,
} from "../services/driveBackupService.js";

const MAX_FILE_BYTES = 25 * 1024 * 1024; // Same limit as the Backup page.
const DOWNLOADS_AT_ONCE = 4;
const TOKEN_LIFETIME_MS = 50 * 60 * 1000; // Google tokens last an hour; renew a little early.
const DRIVE_CONFIG = getDriveBackupConfig();

const RANGES = [
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 90 days" },
  { days: 365, label: "Last year" },
  { days: 0, label: "Everything" },
];

const CHANGE_LABELS = {
  added: "Added",
  removed: "Removed",
  cancelled: "Cancelled",
  reinstated: "Reinstated",
  changed: "Changed",
};

const formatDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value || "Unknown date") : date.toLocaleString();
};

const formatValue = (value) => {
  if (value === undefined || value === null || value === "") return "(empty)";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
};

async function readSnapshot(name, size, getText) {
  if (Number(size) > MAX_FILE_BYTES) throw new Error("larger than 25 MB");
  let backup;
  try {
    backup = JSON.parse(await getText());
  } catch {
    throw new Error("not valid JSON");
  }
  const { errors } = validateBackupShape(backup);
  if (errors.length > 0) throw new Error(errors[0]);
  if (!(await verifyBackupIntegrity(backup)).ok) throw new Error("integrity check failed");
  // Only bookings are kept: daily Drive backups (version 1) hold nothing else.
  return { fileName: name, createdAt: backup.createdAt, reason: backup.reason, bookings: getBackupSection(backup, "bookings") };
}

export default function DatabaseHistoryView() {
  const [steps, setSteps] = useState(null);
  const [skipped, setSkipped] = useState([]);
  const [isReading, setIsReading] = useState(false);
  const [progress, setProgress] = useState("");
  const [loadError, setLoadError] = useState("");
  const [rangeDays, setRangeDays] = useState(30);
  const fileInputRef = useRef(null);
  const tokenRef = useRef(null);

  // files: [{ name, size, getText }]. Reads them a few at a time and shows the result.
  const showSnapshots = async (files) => {
    const results = new Array(files.length);
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        try {
          results[i] = { ok: true, value: await readSnapshot(files[i].name, files[i].size, files[i].getText) };
        } catch (error) {
          results[i] = { ok: false, line: `${files[i].name}: ${error?.message}` };
        }
        done += 1;
        setProgress(`Reading ${done} of ${files.length}…`);
      }
    };
    await Promise.all(Array.from({ length: DOWNLOADS_AT_ONCE }, worker));
    setSkipped(results.filter((r) => !r.ok).map((r) => r.line));
    setSteps(buildBackupTimeline(results.filter((r) => r.ok).map((r) => r.value)));
  };

  const run = async (task) => {
    setIsReading(true);
    setLoadError("");
    setProgress("");
    try {
      await task();
    } catch (error) {
      setLoadError(error?.message || "The backups could not be loaded.");
    } finally {
      setIsReading(false);
      setProgress("");
    }
  };

  const handleFiles = (event) => {
    const files = [...(event.target.files || [])];
    event.target.value = "";
    if (files.length === 0) return;
    run(() => showSnapshots(files.map((file) => ({ name: file.name, size: file.size, getText: () => file.text() }))));
  };

  const loadFromDrive = () =>
    run(async () => {
      if (!tokenRef.current || tokenRef.current.expiresAt < Date.now()) {
        setProgress("Waiting for Google sign-in…");
        const token = await requestDriveToken(DRIVE_CONFIG.clientId);
        tokenRef.current = { token, expiresAt: Date.now() + TOKEN_LIFETIME_MS };
      }
      const { token } = tokenRef.current;
      // Drive refused the sign-in (expired or wrong account): sign in again on the next load.
      const forgetRefusedToken = (error) => {
        if (isDriveAuthError(error)) tokenRef.current = null;
        throw error;
      };
      setProgress("Listing backups in Google Drive…");
      const since = rangeDays ? new Date(Date.now() - rangeDays * 86400000).toISOString() : "";
      const listed = await listDriveBackups(token, DRIVE_CONFIG.folderIds).catch(forgetRefusedToken);
      const files = pickDriveBackups(listed, since);
      if (files.length === 0) throw new Error("No backups were found in Google Drive for that period.");
      await showSnapshots(
        files.map((file) => ({
          name: file.name,
          size: file.size,
          getText: () => downloadDriveFile(token, file.id).catch(forgetRefusedToken),
        }))
      );
    });

  return (
    <section className="hosting-page database-history-page">
      <header className="dashboard-card hosting-header">
        <div className="dashboard-heading-with-icon">
          <span className="section-icon">
            <FaHistory />
          </span>
          <div>
            <p className="dashboard-eyebrow">Dev Mode</p>
            <h2>Database History</h2>
            <p className="hosting-subtitle">
              Loads the scheduled backups from Google Drive and compares each with the one before
              it to show groups added or removed, cancellations and changed fields. Several edits
              made between two backups show as one change. You can also pick backup files by hand.
            </p>
            {!DRIVE_CONFIG.isConfigured && (
              <p className="hosting-muted">
                Google Drive isn&apos;t set up for this app yet (VITE_GOOGLE_CLIENT_ID and
                VITE_GOOGLE_DRIVE_BACKUP_FOLDER_IDS), so only picking files works.
              </p>
            )}
          </div>
        </div>
        <div className="hosting-header-actions">
          <select
            aria-label="Period to load"
            value={rangeDays}
            disabled={isReading || !DRIVE_CONFIG.isConfigured}
            onChange={(event) => setRangeDays(Number(event.target.value))}
          >
            {RANGES.map((range) => (
              <option key={range.days} value={range.days}>
                {range.label}
              </option>
            ))}
          </select>
          <button
            className="primary-dashboard-button"
            type="button"
            disabled={isReading || !DRIVE_CONFIG.isConfigured}
            onClick={loadFromDrive}
          >
            Load from Google Drive
          </button>
          <button className="secondary-dashboard-button" type="button" disabled={isReading} onClick={() => fileInputRef.current?.click()}>
            Choose backup files
          </button>
          <input ref={fileInputRef} type="file" accept=".json,application/json" multiple hidden onChange={handleFiles} />
        </div>
      </header>

      <article className="dashboard-card hosting-sheet" aria-busy={isReading}>
        {progress && <p className="hosting-muted" role="status">{progress}</p>}
        {loadError && (
          <p className="database-history-skipped" role="alert">
            {loadError}
          </p>
        )}
        {skipped.length > 0 && (
          <div className="database-history-skipped" role="alert">
            <strong>Skipped {skipped.length} file{skipped.length === 1 ? "" : "s"}:</strong>
            <ul>
              {skipped.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}

        {steps === null ? (
          <p className="hosting-empty">No backups loaded yet.</p>
        ) : steps.length === 0 ? (
          <p className="hosting-empty">At least two readable backups are needed to compare.</p>
        ) : (
          <ol className="database-history-list">
            {steps.map((step) => (
              <li className="database-history-step" key={`${step.from.fileName}>${step.to.fileName}`}>
                <h3>
                  {formatDate(step.from.createdAt)} → {formatDate(step.to.createdAt)}
                  <span className="hosting-muted">
                    {" "}
                    {step.changes.length === 0 ? "No changes" : `${step.changes.length} change${step.changes.length === 1 ? "" : "s"}`}
                  </span>
                </h3>
                {step.changes.length > 0 && (
                  <ul className="database-history-changes">
                    {step.changes.map((change) => (
                      <li key={`${change.type}-${change.id}`}>
                        <span className={`database-history-badge is-${change.type}`}>{CHANGE_LABELS[change.type]}</span>{" "}
                        <strong>{change.name}</strong>
                        {change.fields && (
                          <details>
                            <summary>
                              {change.fields.length} field{change.fields.length === 1 ? "" : "s"}:{" "}
                              {change.fields.map((field) => field.key).join(", ")}
                            </summary>
                            <table>
                              <tbody>
                                {change.fields.map((field) => (
                                  <tr key={field.key}>
                                    <th scope="row">{field.key}</th>
                                    <td>{formatValue(field.before)}</td>
                                    <td>→ {formatValue(field.after)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </details>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        )}
      </article>
    </section>
  );
}
