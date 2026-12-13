/*
  driveBackupService.js
  -------------------------------------------------------------------------------
  Reads the scheduled backups straight from Google Drive for Database History.

  The person signs in with Google in a popup (Google Identity Services), and
  the app reads the backup folders with that person's own Drive access. Drive
  sharing on the folders decides who can read them; the app holds no key.

  Build variables (neither is a secret):
    VITE_GOOGLE_CLIENT_ID                 OAuth client ID (Web application)
    VITE_GOOGLE_DRIVE_BACKUP_FOLDER_IDS   comma-separated Drive folder IDs
                                          (the Daily, Weekly and Monthly folders)
  -------------------------------------------------------------------------------
*/

const GIS_SRC = "https://accounts.google.com/gsi/client";
const DRIVE_API = "https://www.googleapis.com/drive/v3/files";
const SCOPE = "https://www.googleapis.com/auth/drive.readonly";

// The file name pattern the Apps Script and its retention job use.
const BACKUP_NAME = /^toah-nipi-backup-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z\.json$/;

export function getDriveBackupConfig(env = import.meta.env) {
  const clientId = String(env?.VITE_GOOGLE_CLIENT_ID || "").trim();
  const folderIds = String(env?.VITE_GOOGLE_DRIVE_BACKUP_FOLDER_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return { clientId, folderIds, isConfigured: Boolean(clientId) && folderIds.length > 0 };
}

// When the backup was taken, from its file name (Drive's own dates change when retention copies a file).
export function backupTakenAt(name) {
  const match = BACKUP_NAME.exec(String(name || ""));
  return match ? `${match[1]}T${match[2]}:${match[3]}:${match[4]}Z` : null;
}

/*
  Backup files taken on or after sinceIso (all when empty), oldest first.
  A weekly or monthly checkpoint is a copy of a daily file with the same
  name, so each name is kept once.
*/
export function pickDriveBackups(files, sinceIso = "") {
  const byName = new Map();
  files.forEach((file) => {
    const takenAt = backupTakenAt(file.name);
    if (takenAt && takenAt >= sinceIso && !byName.has(file.name)) byName.set(file.name, { ...file, takenAt });
  });
  return [...byName.values()].sort((a, b) => a.takenAt.localeCompare(b.takenAt));
}

let gisPromise = null;
function loadGoogleIdentity() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  gisPromise ||= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SRC;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => {
      gisPromise = null;
      reject(new Error("Google sign-in could not be loaded. Check the internet connection."));
    };
    document.head.appendChild(script);
  });
  return gisPromise;
}

// Opens the Google sign-in popup; resolves to a short-lived (1 hour) access token.
export async function requestDriveToken(clientId) {
  await loadGoogleIdentity();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (response) =>
        response?.access_token
          ? resolve(response.access_token)
          : reject(new Error(response?.error_description || response?.error || "Google sign-in failed.")),
      error_callback: (error) =>
        reject(new Error(error?.type === "popup_closed" ? "Google sign-in was closed." : error?.message || "Google sign-in failed.")),
    });
    client.requestAccessToken();
  });
}

// A refused sign-in (401/403) is marked, so the page signs in again next time.
export function isDriveAuthError(error) {
  return error?.status === 401 || error?.status === 403;
}

async function driveFetch(token, url) {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (response.ok) return response;
  const error = new Error(
    response.status === 401
      ? "The Google sign-in has expired. Load again to sign in."
      : response.status === 403 || response.status === 404
        ? "This Google account can't open the backup folder. Ask for the folder to be shared with it."
        : `Google Drive returned an error (${response.status}).`
  );
  error.status = response.status;
  throw error;
}

export async function listDriveBackups(token, folderIds) {
  const files = [];
  for (const folderId of folderIds) {
    let pageToken = "";
    do {
      const params = new URLSearchParams({
        q: `'${folderId.replace(/'/g, "")}' in parents and trashed = false`,
        fields: "nextPageToken, files(id, name, size)",
        pageSize: "1000",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
      });
      if (pageToken) params.set("pageToken", pageToken);
      const data = await (await driveFetch(token, `${DRIVE_API}?${params}`)).json();
      files.push(...(data.files || []));
      pageToken = data.nextPageToken || "";
    } while (pageToken);
  }
  return files;
}

export async function downloadDriveFile(token, fileId) {
  return (await driveFetch(token, `${DRIVE_API}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`)).text();
}
