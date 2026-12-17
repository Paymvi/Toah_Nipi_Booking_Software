import { useEffect, useRef, useState } from "react";
import { FaEnvelope, FaRedo } from "react-icons/fa";

import * as portalEmailService from "../services/portalEmailService";
import { formatDate } from "../utils/dateUtils";
import {
  EMAIL_TIME_ZONE,
  REMINDER_OPTIONS,
  REMINDER_PROCESSING_HOUR,
  STOP_REASON_TEXT,
  TEMPLATE_PLACEHOLDERS,
  getContactEmails,
  getTemplateProblems,
  isValidEmail,
  normalizeEmail,
} from "../utils/portalEmail";
import "../styles/components/PortalEmail.css";

const { isMissingEmailSetup, newEmailRequestId } = portalEmailService;

/*
  Guest portal emails in Portal Admin (see docs/portal-email/SETUP.md).
  Nothing here sends on load or re-render: email goes out only from an
  explicit Save that turns a group on, a confirmed manual send or a
  retry, and the server re-checks every one of them.

  Staff see one switch. The server still has three modes: "live" shows as
  On; "disabled" and "test" both show as Off, because no guest is emailed.

  api is the service these screens talk to. The tutorial's fictional demo
  passes its own (portalDemoEmailApi), which has no network access.
*/

const STATUS_LABELS = {
  queued: "Queued",
  sending: "Sending",
  accepted: "Sent",
  delivered: "Delivered",
  bounced: "Bounced",
  simulated: "Not sent (emails off)",
  blocked: "Blocked",
  suppressed: "Not sent",
  cancelled: "Cancelled",
  expired: "Expired",
  failed: "Failed",
  uncertain: "May not have sent",
};

const TRIGGER_LABELS = {
  welcome: "Welcome",
  automatic: "Automatic update",
  manual_welcome: "Welcome, sent again by staff",
  manual_reminder: "Reminder, sent by staff",
};

const UPCOMING_LABELS = {
  assigned: "New-item notice",
  changes: "Changes requested",
  "7d": "7-day reminder",
  "2d": "2-day reminder",
  overdue: "Overdue reminder",
};

// With guest emails off, a send the server simulated or blocked only means "off".
function isNotSentBecauseOff(status, mode) {
  return mode !== "live" && (status === "simulated" || status === "blocked");
}

function getStatusLabel(status, mode) {
  return STATUS_LABELS[isNotSentBecauseOff(status, mode) ? "simulated" : status] || status;
}

function formatWhen(value) {
  return value
    ? new Date(value).toLocaleString("en-US", {
        timeZone: EMAIL_TIME_ZONE,
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
}

function getModeNote(mode) {
  return mode === "live"
    ? "This sends real email."
    : "Guest emails are off, so no guest will get an email. Once they're on, turn this group on again.";
}

function OnOffBadge({ on, label }) {
  return <span className={`portal-email-badge${on ? " portal-email-badge-on" : ""}`}>{label || (on ? "On" : "Off")}</span>;
}

function useNotice() {
  const [notice, setNotice] = useState(null);
  const show = (text, tone = "info") => setNotice(text ? { text, tone } : null);
  return [notice, show];
}

function Notice({ notice }) {
  if (!notice) return null;
  return (
    <p className={`portal-email-notice portal-email-notice-${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}>
      {notice.text}
    </p>
  );
}

export function EmailHistoryList({ rows, showBooking = false, onRetry, busy }) {
  if (!rows?.length) return <p className="portal-email-muted">No emails yet.</p>;
  return (
    <ul className="portal-email-history">
      {rows.map((row) => (
        <li key={row.id}>
          <div className="portal-email-history-main">
            <strong>
              {TRIGGER_LABELS[row.trigger] || row.trigger}
            </strong>
            <span>{row.recipient}</span>
            {showBooking && row.booking_label && <span>{row.booking_label}</span>}
          </div>
          <div className="portal-email-history-meta">
            <span className={`portal-email-status portal-email-status-${isNotSentBecauseOff(row.status, row.mode) ? "simulated" : row.status}`}>{getStatusLabel(row.status, row.mode)}</span>
            <time dateTime={row.created_at}>{formatWhen(row.sent_at || row.created_at)}</time>
            {onRetry && (row.status === "failed" || row.status === "uncertain") && (
              <button className="secondary-dashboard-button" type="button" data-tutorial-guard disabled={Boolean(busy)} onClick={() => onRetry(row)}>
                <FaRedo /> Retry
              </button>
            )}
          </div>
          {row.status_detail && !isNotSentBecauseOff(row.status, row.mode) && <small>{row.status_detail}</small>}
        </li>
      ))}
    </ul>
  );
}

/* =========================================================
   GLOBAL SETTINGS
========================================================= */

function TemplateEditor({ templateKey, template, onSaved, api }) {
  const [subject, setSubject] = useState(template?.subject || "");
  const [body, setBody] = useState(template?.body || "");
  const [saving, setSaving] = useState(false);
  const [notice, showNotice] = useNotice();
  const problems = [
    ...getTemplateProblems(subject, { maxLength: 200, singleLine: true }).map((problem) => `Subject: ${problem}`),
    ...getTemplateProblems(body).map((problem) => `Message: ${problem}`),
  ];
  const changed = subject !== (template?.subject || "") || body !== (template?.body || "");

  async function handleSave() {
    setSaving(true);
    try {
      await api.saveEmailTemplate(templateKey, subject, body);
      showNotice("Wording saved.", "success");
      onSaved();
    } catch (error) {
      showNotice(error?.message || "Could not save the wording.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <fieldset className="portal-email-template">
      <legend>{templateKey === "welcome" ? "Welcome email" : "Update and reminder email"}</legend>
      <label>
        <span>Subject</span>
        <input value={subject} maxLength={200} onChange={(event) => setSubject(event.target.value)} />
      </label>
      <label>
        <span>Message (the task list and portal button are added for you)</span>
        <textarea rows={5} value={body} onChange={(event) => setBody(event.target.value)} />
      </label>
      {problems.length > 0 && (
        <ul className="portal-email-problems" role="alert">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <button className="secondary-dashboard-button" type="button" data-tutorial-guard disabled={!changed || problems.length > 0 || saving} onClick={handleSave}>
        {saving ? "Saving..." : "Save wording"}
      </button>
      <Notice notice={notice} />
    </fieldset>
  );
}

export function PortalEmailSettingsCard({ emailAdmin, onReload, api = portalEmailService }) {
  const [readiness, setReadiness] = useState(null);
  const [readinessError, setReadinessError] = useState("");
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState("");
  const [cap, setCap] = useState("");
  const [notice, showNotice] = useNotice();
  const settings = emailAdmin?.settings;
  const isLive = settings?.mode === "live";

  async function refresh() {
    try {
      setHistory(await api.loadEmailHistory({ limit: 25 }));
    } catch {
      setHistory([]);
    }
    try {
      setReadiness((await api.callPortalEmail("status")).readiness);
      setReadinessError("");
    } catch (error) {
      setReadinessError(error.message);
    }
  }

  // Fetches on mount and after a mode change; state is set only after the requests resolve.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (settings) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.mode_epoch]);

  if (emailAdmin?.missing) {
    return (
      <section className="dashboard-card portal-email-settings">
        <h3>
          <FaEnvelope /> Guest portal emails
        </h3>
        <p className="portal-email-muted">
          Not set up yet: the portal email migration has not been run on this database. See docs/portal-email/SETUP.md.
        </p>
      </section>
    );
  }
  if (!settings) return null;

  async function run(label, action) {
    setBusy(label);
    showNotice("");
    try {
      await action();
    } catch (error) {
      showNotice(error?.message || "Something went wrong.", "error");
    } finally {
      setBusy("");
    }
  }

  // Why guest emails can't go out right now, or "".
  function getSetupProblem() {
    if (readinessError) return readinessError;
    if (!readiness) return "Checking the email setup...";
    if (!readiness.providerReady) return `The email service isn't set up: ${readiness.problems.join(" ")}`;
    if (!readiness.liveEnabled) return "Sending to guests hasn't been allowed on the server yet. See docs/portal-email/SETUP.md, step 7.";
    return "";
  }
  const setupProblem = getSetupProblem();

  function toggleSending() {
    if (isLive) {
      if (!window.confirm("Turn guest emails off?\n\nNothing more is sent, anything waiting to go out is cancelled, and each group must be turned on again later.")) return;
    } else if (
      window.prompt(
        "Turn guest emails on?\n\nReal emails will go to guests, but only for groups you turn on one at a time. Any group turned on earlier must be turned on again.\n\nType ON to continue."
      )?.trim().toUpperCase() !== "ON"
    ) {
      return;
    }
    run("mode", async () => {
      await api.updateEmailSettings({ mode: isLive ? "disabled" : "live" });
      showNotice(`Guest emails are ${isLive ? "off" : "on"}.`, "success");
      onReload();
    });
  }

  function toggleAutomation() {
    const next = !settings.automation_enabled;
    if (next && !window.confirm("Turn automatic emails on?\n\nOnly groups you turned on get them. Nothing already missed is sent.")) return;
    run("automation", async () => {
      await api.updateEmailSettings({ automation_enabled: next });
      onReload();
    });
  }

  async function handleRetry(row) {
    if (!window.confirm(`Retry the email to ${row.recipient}?${row.status === "uncertain" ? "\n\nIt may already have been sent. Retrying within 24 hours of the first attempt cannot duplicate it; after that, check the provider log first." : ""}`)) {
      return;
    }
    await run(row.id, async () => {
      const result = await api.callPortalEmail("retry", { messageId: row.id });
      showNotice(`Retry: ${getStatusLabel(result.results?.[0]?.status, settings.mode) || "done"}.`, "success");
      await refresh();
    });
  }

  return (
    <details className="dashboard-card portal-email-settings" data-tutorial-target="portal-email-card">
      <summary data-tutorial-target="portal-email-summary">
        <span className="portal-email-settings-title">
          <FaEnvelope /> Guest portal emails
        </span>
        <OnOffBadge on={isLive} />
        {isLive && <span className="portal-email-muted">Automatic emails {settings.automation_enabled ? "on" : "off"}</span>}
      </summary>

      <div className="portal-email-settings-body">
        <section>
          <div data-tutorial-target="portal-email-mode" data-tutorial-guard>
            <label className="portal-email-check">
              <input type="checkbox" checked={isLive} disabled={Boolean(busy) || (!isLive && Boolean(setupProblem))} onChange={toggleSending} />
              <strong>Send emails to guests</strong>
            </label>
            <p className="portal-email-muted portal-email-hint">Only groups you turn on, under Emails on their card, get any.</p>
            {setupProblem && <p className="portal-email-muted portal-email-hint">{isLive ? "" : "Can't be turned on yet. "}{setupProblem}</p>}
          </div>

          <div>
            <label className="portal-email-check" data-tutorial-target="portal-email-automatic" data-tutorial-guard>
              <input
                type="checkbox"
                checked={settings.automation_enabled}
                disabled={Boolean(busy) || (!isLive && !settings.automation_enabled)}
                onChange={toggleAutomation}
              />
              <strong>Send automatic emails</strong>
            </label>
            <p className="portal-email-muted portal-email-hint" data-tutorial-target="portal-email-timing">
              New-task notices go out within about half an hour. Due-date reminders go out after {REMINDER_PROCESSING_HOUR}:00 AM New York time.
            </p>
          </div>
          <Notice notice={notice} />
        </section>

        <details className="portal-email-more">
          <summary data-tutorial-target="portal-email-templates-summary">Email wording</summary>
          <div className="portal-email-more-body" data-tutorial-target="portal-email-templates">
            <p className="portal-email-muted">
              These fill in by themselves: {TEMPLATE_PLACEHOLDERS.map((name) => `{{${name}}}`).join(", ")}. Leave a blank line to start a new
              paragraph.
            </p>
            {["welcome", "update"].map((key) => (
              <TemplateEditor
                key={`${key}-${emailAdmin.templates[key]?.updated_at || ""}`}
                templateKey={key}
                template={emailAdmin.templates[key]}
                onSaved={onReload}
                api={api}
              />
            ))}
          </div>
        </details>

        <details className="portal-email-more">
          <summary>Daily limit ({settings.live_cap_per_day})</summary>
          <label className="portal-email-inline portal-email-more-body">
            <span>Most emails in 24 hours</span>
            <input
              type="number"
              min={1}
              max={200}
              value={cap === "" ? settings.live_cap_per_day : cap}
              onChange={(event) => setCap(event.target.value)}
            />
            <button
              className="secondary-dashboard-button"
              type="button"
              data-tutorial-guard
              disabled={cap === "" || Number(cap) === settings.live_cap_per_day || Boolean(busy)}
              onClick={() =>
                run("cap", async () => {
                  await api.updateEmailSettings({ live_cap_per_day: Number(cap) });
                  setCap("");
                  onReload();
                })
              }
            >
              Save limit
            </button>
          </label>
        </details>

        <details className="portal-email-more">
          <summary>Recent emails</summary>
          <div className="portal-email-more-body">
            <EmailHistoryList rows={history} showBooking onRetry={handleRetry} busy={busy} />
          </div>
        </details>
      </div>
    </details>
  );
}

/* =========================================================
   PER-BOOKING PANEL
========================================================= */

function buildDraft(state, record, active) {
  const contacts = getContactEmails(record.email);
  const recipients = state.recipients.map((row) => ({
    email: row.email,
    selected: row.selected,
    addedByStaff: row.added_by_staff,
    onFile: contacts.includes(row.email),
  }));
  contacts
    .filter((email) => !recipients.some((row) => row.email === email))
    .forEach((email) => recipients.push({ email, selected: false, addedByStaff: false, onFile: true }));

  const options = {};
  state.items.forEach((item) => {
    options[`task:${item.id}`] = {
      email_assign: Boolean(item.email_assign),
      email_changes: Boolean(item.email_changes),
      email_reminders: item.email_reminders || [],
    };
  });
  state.documents
    .filter((document) => !document.uploaded_by_guest)
    .forEach((document) => {
      options[`document:${document.id}`] = { email_assign: Boolean(document.email_assign) };
    });

  return { recipients, options, enable: active };
}

function getAutomationLabel(automation, settings) {
  if (!automation?.enabled) return "Off";
  if (automation.mode_epoch !== settings.mode_epoch) return "Off (turn on again)";
  if (automation.stopped_reason) return `Stopped: ${STOP_REASON_TEXT[automation.stopped_reason]}`;
  if (automation.paused) return "Paused";
  return "On";
}

export default function PortalEmailPanel({ record, emailAdmin, onClose, api = portalEmailService }) {
  const settings = emailAdmin?.settings;
  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [overview, setOverview] = useState(null);
  const [overviewError, setOverviewError] = useState("");
  const [draft, setDraft] = useState(null);
  const [newEmail, setNewEmail] = useState("");
  const [addNotice, setAddNotice] = useState(null);
  const [previewKind, setPreviewKind] = useState("welcome");
  const [busy, setBusy] = useState("");
  const [notice, showNotice] = useNotice();
  // One request id per deliberate click; reused only if that same click is retried after an error.
  const pendingRequests = useRef({});

  const automation = state?.automation;
  const active = Boolean(automation?.enabled && settings && automation.mode_epoch === settings.mode_epoch);

  async function load() {
    try {
      const next = await api.loadBookingEmailState(record.id);
      setState(next);
      setDraft(buildDraft(next, record, Boolean(next.automation?.enabled && next.automation.mode_epoch === settings?.mode_epoch)));
      setLoadError("");
    } catch (error) {
      setLoadError(
        isMissingEmailSetup(error)
          ? "Portal emails are not set up on this database yet (run the portal email migration)."
          : "Could not load this booking's email settings."
      );
    }
    try {
      setOverview(await api.callPortalEmail("overview", { bookingId: record.id }));
      setOverviewError("");
    } catch (error) {
      setOverviewError(error.message);
    }
  }

  // Reloads when the portal list refreshes; state is set only after the requests resolve.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (settings) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.id, record.checklistItems, record.documents, settings?.mode_epoch]);

  if (!settings) {
    return (
      <section className="portal-email-panel">
        <p className="portal-email-muted">{emailAdmin?.missing ? "Portal emails are not set up on this database yet." : "Loading email settings..."}</p>
      </section>
    );
  }

  const selected = (draft?.recipients || []).filter((row) => row.selected).map((row) => row.email);
  // Staff-only tasks never email the guest, so they aren't listed.
  const guestItems = (state?.items || []).filter((item) => item.guest_action && item.guest_action !== "none");
  const sharedDocuments = (state?.documents || []).filter((document) => !document.uploaded_by_guest);
  const isLive = settings.mode === "live";

  function updateRecipient(email, changes) {
    setDraft((current) => ({
      ...current,
      recipients: current.recipients.map((row) => (row.email === email ? { ...row, ...changes } : row)),
    }));
  }

  function removeRecipient(email) {
    setDraft((current) => ({ ...current, recipients: current.recipients.filter((row) => row.email !== email) }));
  }

  function addRecipient(event) {
    event.preventDefault();
    const email = normalizeEmail(newEmail);
    if (!isValidEmail(email)) {
      setAddNotice({ text: "Enter one valid email address.", tone: "error" });
      return;
    }
    if (draft.recipients.some((row) => row.email === email)) {
      setAddNotice({ text: "That address is already listed.", tone: "error" });
      return;
    }
    setDraft((current) => ({
      ...current,
      recipients: [...current.recipients, { email, selected: false, addedByStaff: true, onFile: false }],
    }));
    setNewEmail("");
    setAddNotice({ text: "Added. Tick it to send to it, then Save.", tone: "info" });
  }

  function updateOption(key, changes) {
    setDraft((current) => ({ ...current, options: { ...current.options, [key]: { ...current.options[key], ...changes } } }));
  }

  function toggleReminder(key, value) {
    const reminders = draft.options[key].email_reminders;
    updateOption(key, {
      email_reminders: reminders.includes(value) ? reminders.filter((entry) => entry !== value) : [...reminders, value],
    });
  }

  async function run(label, action) {
    setBusy(label);
    showNotice("");
    try {
      await action();
    } catch (error) {
      showNotice(error?.message || "Something went wrong.", "error");
    } finally {
      setBusy("");
      load();
    }
  }

  function describeResults(results = []) {
    if (!results.length) return "Nothing new was sent, because it already went out.";
    return results.map((result) => `${result.recipient}: ${getStatusLabel(result.status, settings.mode)}`).join("; ");
  }

  function handleSave() {
    if (draft.enable && selected.length === 0) {
      showNotice("Tick at least one person before turning emails on.", "error");
      return;
    }
    if (draft.enable && !active) {
      const confirmed = window.confirm(
        [
          `Turn on emails for ${record.organizationName} and send the welcome email?`,
          "",
          getModeNote(settings.mode),
          "",
          "To:",
          ...selected.map((email) => `  - ${email}`),
        ].join("\n")
      );
      if (!confirmed) return;
    }

    run("save", async () => {
      await api.saveEmailRecipients(record.id, state.recipients, draft.recipients);
      await api.saveItemEmailOptions(state.items, state.documents, draft.options);
      if (draft.enable && !active) {
        const result = await api.callPortalEmail("activate", { bookingId: record.id });
        showNotice(`Emails are on for this group. Welcome email: ${describeResults(result.welcome)}`, "success");
      } else if (!draft.enable && active) {
        await api.callPortalEmail("deactivate", { bookingId: record.id });
        showNotice("Emails are off for this group.", "success");
      } else {
        showNotice("Saved.", "success");
      }
    });
  }

  function handleAutomation(action) {
    const text =
      action === "resume"
        ? `Resume automatic emails for ${record.organizationName}?\n\nEmails missed while stopped aren't sent, except an overdue reminder that hasn't gone out yet.`
        : `Pause automatic emails for ${record.organizationName}?`;
    if (!window.confirm(text)) return;
    run(action, async () => {
      await api.callPortalEmail(action, { bookingId: record.id });
      showNotice(action === "resume" ? "Automatic emails resumed." : "Automatic emails paused.", "success");
    });
  }

  function handleManualSend(kind) {
    const savedSelected = state.recipients.filter((row) => row.selected).map((row) => row.email);
    if (savedSelected.length === 0) {
      showNotice("Tick at least one person and Save first.", "error");
      return;
    }
    const label = kind === "welcome" ? "Resend the welcome email" : "Send a reminder of outstanding tasks now";
    if (!window.confirm([`${label} for ${record.organizationName}?`, "", getModeNote(settings.mode), "", "To:", ...savedSelected.map((email) => `  - ${email}`)].join("\n"))) {
      return;
    }
    let confirmCompleted = false;
    if (kind === "welcome" && overview?.complete) {
      confirmCompleted = window.confirm("This portal is 100% complete, so automatic emails are stopped. Send the welcome email anyway?");
      if (!confirmCompleted) return;
    }
    const requestKey = `${kind}:${savedSelected.join(",")}`;
    if (pendingRequests.current[kind]?.key !== requestKey) {
      pendingRequests.current[kind] = { key: requestKey, id: newEmailRequestId() };
    }
    run(kind, async () => {
      const result = await api.callPortalEmail("send", {
        bookingId: record.id,
        kind,
        requestId: pendingRequests.current[kind].id,
        confirmCompleted,
      });
      delete pendingRequests.current[kind];
      showNotice(describeResults(result.results), "success");
    });
  }

  function handleRetry(row) {
    if (!window.confirm(`Retry the email to ${row.recipient}?`)) return;
    run(row.id, async () => {
      const result = await api.callPortalEmail("retry", { messageId: row.id });
      showNotice(`Retry: ${describeResults(result.results)}`, "success");
    });
  }

  const preview = overview?.previews?.[previewKind];
  const hasUnsavedChoices = Boolean(
    draft && state && (newEmail.trim() || JSON.stringify(draft) !== JSON.stringify(buildDraft(state, record, active)))
  );

  return (
    <section
      className="portal-email-panel"
      aria-label={`Portal emails for ${record.organizationName}`}
      data-tutorial-target="portal-email-panel"
      data-tutorial-unsaved={hasUnsavedChoices ? "email choices in Portal Admin" : undefined}
    >
      <header className="portal-email-panel-header">
        <div data-tutorial-target="portal-email-state">
          <h4>
            <FaEnvelope /> Portal emails
            <OnOffBadge on={active && !automation.paused && !automation.stopped_reason} label={getAutomationLabel(automation, settings)} />
          </h4>
          {!isLive && <p>Guest emails are off for every group, so nothing is sent to guests.</p>}
          {isLive && !settings.automation_enabled && <p>Automatic emails are off for every group.</p>}
        </div>
        <button className="secondary-dashboard-button" type="button" onClick={onClose}>
          Close
        </button>
      </header>

      {loadError && <p className="portal-email-notice portal-email-notice-error">{loadError}</p>}
      {overviewError && <p className="portal-email-notice portal-email-notice-error">{overviewError}</p>}
      {overview?.ineligibleReason && (
        <p className="portal-email-notice portal-email-notice-error">No guest emails for this record: {overview.ineligibleReason}</p>
      )}

      {draft && state && (
        <>
          <fieldset className="portal-email-section" data-tutorial-target="portal-email-recipients">
            <legend>1. Who gets emails</legend>
            <p className="portal-email-muted">Everyone ticked gets this group&apos;s private portal link, so tick only the group&apos;s own contacts.</p>
            {draft.recipients.length === 0 && <p className="portal-email-muted">No email address on file. Add one below.</p>}
            <ul className="portal-email-recipients">
              {draft.recipients.map((row) => (
                <li key={row.email}>
                  <label className="portal-email-check">
                    <input type="checkbox" checked={row.selected} onChange={(event) => updateRecipient(row.email, { selected: event.target.checked })} />
                    <span>{row.email}</span>
                  </label>
                  {!row.onFile && (
                    <>
                      <small>{row.addedByStaff ? "Added by staff" : "No longer the contact on file"}</small>
                      <button className="portal-email-link-button" type="button" aria-label={`Remove ${row.email}`} onClick={() => removeRecipient(row.email)}>
                        Remove
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
            <form className="portal-email-add" onSubmit={addRecipient} noValidate>
              <input
                type="email"
                aria-label="Add another email"
                placeholder="Add another email"
                value={newEmail}
                autoComplete="off"
                onChange={(event) => setNewEmail(event.target.value)}
              />
              <button className="secondary-dashboard-button" type="submit">
                Add
              </button>
            </form>
            <Notice notice={addNotice} />
          </fieldset>

          <fieldset className="portal-email-section" data-tutorial-target="portal-email-items">
            <legend>2. What to email about</legend>
            {guestItems.length === 0 && sharedDocuments.length === 0 ? (
              <p className="portal-email-muted">Nothing to email about yet. Assign a task or document first.</p>
            ) : (
              <>
                <p className="portal-email-muted">Reminders need a due date, and stop once the guest has done the task.</p>
                <div className="portal-email-grid-scroll">
                  <table className="portal-email-grid">
                    <thead>
                      <tr>
                        <th scope="col">Task or document</th>
                        <th scope="col">When added</th>
                        {REMINDER_OPTIONS.map((reminder) => (
                          <th key={reminder.value} scope="col">
                            {reminder.label}
                          </th>
                        ))}
                        <th scope="col">Changes requested</th>
                      </tr>
                    </thead>
                    <tbody>
                      {guestItems.map((item) => {
                        const key = `task:${item.id}`;
                        const option = draft.options[key];
                        return (
                          <tr key={key}>
                            <th scope="row">
                              {item.title}
                              <small>{item.due_date ? `Due ${formatDate(item.due_date)}` : "No due date"}</small>
                            </th>
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`${item.title}: when added`}
                                checked={option.email_assign}
                                onChange={(event) => updateOption(key, { email_assign: event.target.checked })}
                              />
                            </td>
                            {REMINDER_OPTIONS.map((reminder) => (
                              <td key={reminder.value}>
                                <input
                                  type="checkbox"
                                  aria-label={`${item.title}: ${reminder.label}`}
                                  title={item.due_date ? undefined : "Needs a due date"}
                                  disabled={!item.due_date}
                                  checked={option.email_reminders.includes(reminder.value)}
                                  onChange={() => toggleReminder(key, reminder.value)}
                                />
                              </td>
                            ))}
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`${item.title}: changes requested`}
                                checked={option.email_changes}
                                onChange={(event) => updateOption(key, { email_changes: event.target.checked })}
                              />
                            </td>
                          </tr>
                        );
                      })}
                      {sharedDocuments.map((document) => {
                        const key = `document:${document.id}`;
                        return (
                          <tr key={key}>
                            <th scope="row">
                              {document.title}
                              <small>Document</small>
                            </th>
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`${document.title}: when added`}
                                checked={draft.options[key].email_assign}
                                onChange={(event) => updateOption(key, { email_assign: event.target.checked })}
                              />
                            </td>
                            <td colSpan={REMINDER_OPTIONS.length + 1} />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </fieldset>

          <fieldset className="portal-email-section" data-tutorial-target="portal-email-enable">
            <legend>3. Turn on and save</legend>
            <label className="portal-email-check">
              <input
                type="checkbox"
                checked={draft.enable}
                disabled={Boolean(overview?.ineligibleReason)}
                onChange={(event) => setDraft((current) => ({ ...current, enable: event.target.checked }))}
              />
              <strong>Send emails to this group</strong>
            </label>
            {!active && <p className="portal-email-muted portal-email-hint">The first time, each person ticked also gets the welcome email.</p>}
            <div className="portal-email-actions">
              <button className="primary-dashboard-button" type="button" data-tutorial-guard disabled={Boolean(busy)} onClick={handleSave}>
                {busy === "save" ? "Saving..." : "Save"}
              </button>
              {active && !automation.paused && !automation.stopped_reason && (
                <button className="secondary-dashboard-button" type="button" data-tutorial-guard disabled={Boolean(busy)} onClick={() => handleAutomation("pause")}>
                  Pause
                </button>
              )}
              {active && (automation.paused || automation.stopped_reason) && (
                <button className="secondary-dashboard-button" type="button" data-tutorial-guard disabled={Boolean(busy)} onClick={() => handleAutomation("resume")}>
                  Resume
                </button>
              )}
            </div>
            <Notice notice={notice} />

            {active && overview && (
              <div className="portal-email-upcoming" data-tutorial-target="portal-email-upcoming">
                <h5>Coming up</h5>
                {overview.automationBlock ? (
                  <p className="portal-email-muted">{overview.automationBlock}</p>
                ) : overview.upcoming?.length ? (
                  <ul>
                    {overview.upcoming.map((entry) => (
                      <li key={`${entry.date}-${entry.trigger}-${entry.id}-${entry.version}`}>
                        <time dateTime={entry.date}>{formatDate(entry.date)}</time> {UPCOMING_LABELS[entry.trigger]}: {entry.title}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="portal-email-muted">Nothing scheduled.</p>
                )}
              </div>
            )}
          </fieldset>

          <details className="portal-email-more">
            <summary data-tutorial-target="portal-email-send-now-summary">Send an email now</summary>
            <div className="portal-email-more-body" data-tutorial-target="portal-email-send-now">
              <p className="portal-email-muted">Goes to the people ticked and saved above. You&apos;ll be asked to confirm.</p>
              <div className="portal-email-actions">
                <button className="secondary-dashboard-button" type="button" data-tutorial-guard disabled={Boolean(busy) || Boolean(overview?.ineligibleReason)} onClick={() => handleManualSend("reminder")}>
                  {busy === "reminder" ? "Sending..." : "Send a reminder"}
                </button>
                <button className="secondary-dashboard-button" type="button" data-tutorial-guard disabled={Boolean(busy) || Boolean(overview?.ineligibleReason)} onClick={() => handleManualSend("welcome")}>
                  {busy === "welcome" ? "Sending..." : "Resend the welcome"}
                </button>
              </div>
            </div>
          </details>

          <details className="portal-email-more">
            <summary data-tutorial-target="portal-email-preview-summary">Preview the emails</summary>
            <div className="portal-email-more-body" data-tutorial-target="portal-email-preview">
              <div className="portal-email-actions" role="tablist" aria-label="Email preview">
                {[
                  ["welcome", "Welcome"],
                  ["reminder", "Reminder"],
                ].map(([kind, label]) => (
                  <button
                    key={kind}
                    role="tab"
                    aria-selected={previewKind === kind}
                    className={previewKind === kind ? "primary-dashboard-button" : "secondary-dashboard-button"}
                    type="button"
                    onClick={() => setPreviewKind(kind)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {preview ? (
                <>
                  <p>
                    <strong>Subject:</strong> {preview.subject}
                  </p>
                  <iframe className="portal-email-preview-frame" title={`${previewKind} email preview`} sandbox="" srcDoc={preview.html} />
                </>
              ) : (
                <p className="portal-email-muted">{overviewError ? "Preview unavailable." : "Loading preview..."}</p>
              )}
            </div>
          </details>

          <details className="portal-email-more">
            <summary data-tutorial-target="portal-email-history-summary">History ({state.history.length})</summary>
            <div className="portal-email-more-body" data-tutorial-target="portal-email-history">
              <EmailHistoryList rows={state.history} onRetry={handleRetry} busy={busy} />
            </div>
          </details>
        </>
      )}
    </section>
  );
}
