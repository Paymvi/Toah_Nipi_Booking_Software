import { useEffect, useMemo, useState } from "react";
import { FaPlus, FaRegEdit, FaTrashAlt } from "react-icons/fa";

import { supabase } from "../lib/supabaseClient";
import { deleteDraftWithClient, fetchDraftsWithClient } from "../services/bookingDrafts";
import { getBookingSaveErrorMessage } from "../services/bookingSave";
import { DRAFT_FILTERS, filterDraftSummaries, getDraftSummary } from "../utils/bookingDraft";
import { formatDateRange } from "../utils/dateUtils";

/*
  Booking forms saved before they were complete (bookingDrafts.js). Drafts
  are not bookings: they live in their own table, so nothing else in the app
  (calendar, reports, portal, emails, lodging) sees them until completed.
*/

function formatUpdatedAt(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function DraftBookingsView({ canEdit = true, onOpenDraft, onNewBooking }) {
  const [drafts, setDrafts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [deletingId, setDeletingId] = useState("");

  const loadDrafts = () =>
    fetchDraftsWithClient(supabase)
      .then(
        (rows) => {
          setDrafts(rows);
          setLoadError("");
        },
        (error) => {
          console.error("Could not load draft bookings:", error);
          setLoadError(error?.code ? getBookingSaveErrorMessage(error) : error?.message || "Could not load draft bookings.");
        }
      )
      .finally(() => setIsLoading(false));

  useEffect(() => {
    loadDrafts();
  }, []);

  const summaries = useMemo(() => drafts.map(getDraftSummary), [drafts]);
  const rows = useMemo(() => filterDraftSummaries(summaries, { query, filter }), [summaries, query, filter]);

  const deleteDraft = async (summary) => {
    const draft = drafts.find((item) => item.id === summary.id);
    if (!draft) return;
    const name = summary.name || "this untitled draft";
    if (!window.confirm(`Delete the draft for ${name}? Everything entered in it is removed. This can't be undone.`)) {
      return;
    }
    try {
      setDeletingId(draft.id);
      await deleteDraftWithClient(supabase, draft);
      setDrafts((current) => current.filter((item) => item.id !== draft.id));
    } catch (error) {
      console.error("Could not delete draft booking:", error);
      alert(error?.code ? getBookingSaveErrorMessage(error) : "The draft could not be deleted.");
      loadDrafts();
    } finally {
      setDeletingId("");
    }
  };

  return (
    <section className="hosting-page draft-bookings-page">
      <header className="dashboard-card hosting-header">
        <div className="dashboard-heading-with-icon">
          <span className="section-icon">
            <FaRegEdit />
          </span>
          <div>
            <p className="dashboard-eyebrow">Bookings</p>
            <h2>Draft Bookings</h2>
            <p className="hosting-subtitle">
              Booking forms saved before every detail was known. Drafts aren't bookings yet: they don't appear on the
              calendar, reports or guest portal, send no emails and hold no lodging until you complete them.
            </p>
          </div>
        </div>

        <div className="hosting-header-actions">
          <span className="hosting-count">
            {drafts.length} draft{drafts.length === 1 ? "" : "s"}
          </span>
          {canEdit && (
            <button className="primary-dashboard-button" type="button" onClick={onNewBooking}>
              <FaPlus aria-hidden="true" />
              New Booking
            </button>
          )}
        </div>
      </header>

      <article className="dashboard-card hosting-sheet">
        <div className="hosting-sheet-controls">
          <label>
            <span>Search</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Group, contact or email"
            />
          </label>
          <label>
            <span>Show</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              {DRAFT_FILTERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button className="secondary-dashboard-button" type="button" onClick={loadDrafts}>
            Refresh
          </button>
        </div>

        {loadError && <p className="draft-bookings-error" role="alert">{loadError}</p>}

        {isLoading ? (
          <p className="hosting-empty">Loading drafts…</p>
        ) : rows.length === 0 ? (
          <p className="hosting-empty">
            {drafts.length === 0
              ? "No drafts. Use Save as Draft on the booking form when you don't have every detail yet."
              : "No drafts match this search."}
          </p>
        ) : (
          <ul className="draft-bookings-list">
            {rows.map((summary) => (
              <li className="draft-booking-card" key={summary.id}>
                <div className="draft-booking-main">
                  <h3>
                    {summary.name || <span className="draft-booking-untitled">Untitled draft</span>}
                    <span className="draft-badge">Draft</span>
                  </h3>
                  <p className="hosting-muted">
                    {summary.startDate ? formatDateRange(summary.startDate, summary.endDate) : "No dates yet"}
                    {" · "}
                    {summary.contactName || "No contact yet"}
                  </p>
                  <p className="hosting-muted">Last changed {formatUpdatedAt(summary.updatedAt) || "—"}</p>
                </div>

                <div className="draft-booking-progress">
                  <span className={summary.isReady ? "draft-ready" : "draft-needs"}>
                    {summary.isReady
                      ? "Ready to complete"
                      : `${summary.completed} of ${summary.total} required details`}
                  </span>
                  <progress value={summary.completed} max={summary.total} aria-label="Required details filled in" />
                  {!summary.isReady && (
                    <p className="draft-booking-missing">
                      Missing: {summary.missing.map((field) => field.label).join(", ")}
                    </p>
                  )}
                </div>

                <div className="draft-booking-actions">
                  <button
                    className="primary-dashboard-button"
                    type="button"
                    onClick={() => onOpenDraft(drafts.find((item) => item.id === summary.id))}
                  >
                    {canEdit ? "Continue editing" : "View"}
                  </button>
                  {canEdit && (
                    <button
                      className="secondary-dashboard-button"
                      type="button"
                      disabled={deletingId === summary.id}
                      onClick={() => deleteDraft(summary)}
                      aria-label={`Delete draft ${summary.name || "untitled"}`}
                    >
                      <FaTrashAlt aria-hidden="true" />
                      {deletingId === summary.id ? "Deleting…" : "Delete"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </article>
    </section>
  );
}
