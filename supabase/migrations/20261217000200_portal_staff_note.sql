-- Guest portal: guests see the note staff wrote when sending a task back.
-- Review before running; safe to run more than once. No data is changed.
--
-- Notes already saved on tasks that are still waiting on the guest show too.
-- To read them first:
--   select booking_id, title, staff_review_note from public.portal_checklist_items
--   where status = 'waitingOnGuest' and staff_review_note <> '';
--
-- Prerequisites: 20261028000300_portal_corrections.sql and
-- 20261120000100_portal_cancelled_and_private_status.sql. The function below is
-- the second file's version with 'staffNote' added. If that file is ever run
-- again AFTER this one, run this one again too.
--
-- Rollback: run 20261120000100_portal_cancelled_and_private_status.sql again
-- (then 20261217000100_portal_linen_task.sql, which that file also resets).

do $$
begin
  if to_regprocedure('public.portal_booking_is_cancelled(text,text,jsonb)') is null then
    raise exception 'Run 20261120000100_portal_cancelled_and_private_status.sql first.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'portal_checklist_items' and column_name = 'staff_review_note'
  ) then
    raise exception 'Run 20261028000300_portal_corrections.sql first.';
  end if;
end
$$;

create or replace function public.get_portal_record(p_portal_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_checklist_items jsonb;
  v_documents jsonb;
  v_signed_documents jsonb;
  v_signing_on boolean;
  v_retreat_dates text;
  v_guest_count text;
begin
  if p_portal_token is null or length(trim(p_portal_token)) < 20 then
    return null;
  end if;

  select *
  into v_booking
  from public.bookings
  where portal_token = trim(p_portal_token)
  limit 1;

  if not found then
    return null;
  end if;

  if v_booking.start_date is null and v_booking.end_date is null then
    v_retreat_dates := 'Dates not set';
  elsif v_booking.start_date is null then
    v_retreat_dates := to_char(v_booking.end_date, 'Mon FMDD, YYYY');
  elsif v_booking.end_date is null or v_booking.start_date = v_booking.end_date then
    v_retreat_dates := to_char(v_booking.start_date, 'Mon FMDD, YYYY');
  elsif date_trunc('month', v_booking.start_date) = date_trunc('month', v_booking.end_date)
    and date_trunc('year', v_booking.start_date) = date_trunc('year', v_booking.end_date) then
    v_retreat_dates :=
      to_char(v_booking.start_date, 'Mon FMDD') ||
      '–' ||
      to_char(v_booking.end_date, 'FMDD, YYYY');
  else
    v_retreat_dates :=
      to_char(v_booking.start_date, 'Mon FMDD, YYYY') ||
      '–' ||
      to_char(v_booking.end_date, 'Mon FMDD, YYYY');
  end if;

  -- Cancelled: enough for the "this booking was cancelled" page, nothing else.
  if public.portal_booking_is_cancelled(v_booking.status, v_booking.date_of_cancellation, v_booking.raw_data) then
    return jsonb_build_object(
      'cancelled', true,
      'groupName', coalesce(nullif(v_booking.organization_name, ''), 'Unnamed Organization'),
      'staffEmail', 'office@toahnipi.org',
      'retreatDates', v_retreat_dates,
      'checklistItems', '[]'::jsonb,
      'documents', '[]'::jsonb,
      'signedDocuments', '[]'::jsonb
    );
  end if;

  v_signing_on := public.portal_signing_enabled_for(v_booking.id);
  v_guest_count := coalesce(nullif(v_booking.attendee_count, ''), 'Guest count not set');

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', i.item_id,
        'title', i.title,
        'description', coalesce(i.description, ''),
        'status', i.status,
        'required', i.required,
        'lastChanged', coalesce(to_char(i.last_changed_at, 'Mon FMDD, YYYY'), 'Not changed yet'),
        'dueDate', coalesce(to_char(i.due_date, 'Mon FMDD, YYYY'), 'No due date'),
        'helperText', coalesce(i.helper_text, ''),
        'staffNote', case when i.status = 'waitingOnGuest' then coalesce(i.staff_review_note, '') else '' end,
        'uploadedFileName', i.uploaded_file_name,
        'guestAction', i.guest_action,
        'signDocumentId',
          case when v_signing_on and i.guest_action = 'upload_file' then i.sign_document_id end,
        'signature', (
          select jsonb_build_object(
            'id', s.id,
            'signedAt', s.signed_at,
            'signerName', s.signer_name,
            'documentTitle', s.document_title
          )
          from public.portal_signatures s
          where s.checklist_item_id = i.id
          order by s.signed_at desc
          limit 1
        )
      )
      order by i.sort_order, i.created_at
    ),
    '[]'::jsonb
  )
  into v_checklist_items
  from public.portal_checklist_items i
  where i.booking_id = v_booking.id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', id,
        'itemId', item_id,
        'title', title,
        'type', document_type,
        'fileName', coalesce(file_name, ''),
        'status', status,
        'lastChanged', coalesce(to_char(last_changed_at, 'Mon FMDD, YYYY'), to_char(updated_at, 'Mon FMDD, YYYY')),
        'note', coalesce(note, ''),
        'uploadedByGuest', uploaded_by_guest
      )
      order by created_at desc
    ),
    '[]'::jsonb
  )
  into v_documents
  from public.portal_documents
  where booking_id = v_booking.id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'title', s.document_title,
        'itemTitle', s.item_title,
        'signerName', s.signer_name,
        'signedAt', s.signed_at
      )
      order by s.signed_at desc
    ),
    '[]'::jsonb
  )
  into v_signed_documents
  from public.portal_signatures s
  where s.booking_id = v_booking.id;

  -- No 'status': the booking status is internal to staff.
  return jsonb_build_object(
    'id', v_booking.id,
    'portalToken', v_booking.portal_token,
    'cancelled', false,
    'groupName', coalesce(nullif(v_booking.organization_name, ''), 'Unnamed Organization'),
    'contactName', coalesce(v_booking.contact_name, ''),
    'contactEmail', coalesce(v_booking.email, ''),
    'staffEmail', 'office@toahnipi.org',
    'retreatDates', v_retreat_dates,
    'guestCount', v_guest_count,
    'lastUpdated', coalesce(to_char(v_booking.updated_at, 'Mon FMDD, YYYY'), ''),
    'checklistItems', v_checklist_items,
    'documents', v_documents,
    'signedDocuments', v_signed_documents
  );
end;
$$;
