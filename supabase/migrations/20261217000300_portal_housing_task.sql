-- Guest portal: the "Confirm housing list" task takes a typed answer.
-- Review before running; safe to run more than once. No data is changed.
--
-- Prerequisite: 20261120000100_portal_cancelled_and_private_status.sql. The
-- three functions below replace the ones in 20261217000100_portal_linen_task.sql
-- and include the linen task. If either of those files is ever run again AFTER
-- this one, run this one again too.
--
-- Rollback: run 20261217000100_portal_linen_task.sql again.

do $$
begin
  if to_regprocedure('public.portal_booking_is_cancelled(text,text,jsonb)') is null then
    raise exception 'Run 20261120000100_portal_cancelled_and_private_status.sql first.';
  end if;
end
$$;

create or replace function public.portal_get_booking_reference(p_portal_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attendee_count text;
  v_food_allergies text;
  v_linen_sets text;
  v_housing text;
begin
  if p_portal_token is null or length(trim(p_portal_token)) < 20 then
    return jsonb_build_object('guestCount', '', 'foodAllergies', '', 'linenSets', '', 'housing', '');
  end if;

  select coalesce(attendee_count::text, ''), coalesce(food_allergies, ''),
    -- Imported bookings hold staff's own linen wording, so only send it once the task is assigned.
    case when exists (
      select 1 from public.portal_checklist_items i
      where i.booking_id = b.id and i.item_id = 'linen-set-list'
    ) then coalesce(linen_sets, '') else '' end,
    case when exists (
      select 1 from public.portal_checklist_items i
      where i.booking_id = b.id and i.item_id = 'housing-list'
    ) then coalesce(
      -- Same text as the dashboard (getLegacyLodgingText): buildings, floors, rooms and counts.
      nullif(concat_ws('; ',
        case when btrim(buildings_rooms) !~* '^(unassigned|no room)?$' then btrim(buildings_rooms) end,
        case when btrim(room_name) !~* '^(unassigned|no room)?$'
          and btrim(room_name) is distinct from btrim(buildings_rooms) then btrim(room_name) end
      ), ''),
      -- Some imported bookings only have a count per building.
      (
        select string_agg(l.label || ': ' || l.guests, '; ' order by l.sort)
        from (
          select f.sort, f.label, btrim(raw_data -> 'rentalFormDetails' ->> f.field) as guests
          from (values
            (1, 'lodgingBethel', 'Bethel'),
            (2, 'lodgingHebronThird', 'Hebron 3rd Floor'),
            (3, 'lodgingHebronBunks', 'Hebron Bunks'),
            (4, 'lodgingDothan', 'Dothan'),
            (5, 'lodgingAjalon', 'Ajalon'),
            (6, 'lodgingCapernaum', 'Capernaum'),
            (7, 'lodgingGuestHouse', 'Guest House'),
            (8, 'lodgingCamping', 'Camping')
          ) as f(sort, field, label)
        ) l
        where l.guests ~ '^[0-9]+$' and l.guests !~ '^0+$'
      ),
      ''
    ) else '' end
  into v_attendee_count, v_food_allergies, v_linen_sets, v_housing
  from public.bookings b
  where portal_token = trim(p_portal_token)
    and not public.portal_booking_is_cancelled(status, date_of_cancellation, raw_data)
  limit 1;

  if not found then
    return jsonb_build_object('guestCount', '', 'foodAllergies', '', 'linenSets', '', 'housing', '');
  end if;

  return jsonb_build_object(
    'guestCount', coalesce(v_attendee_count, ''),
    'foodAllergies', coalesce(v_food_allergies, ''),
    'linenSets', coalesce(v_linen_sets, ''),
    'housing', coalesce(v_housing, '')
  );
end;
$$;

create or replace function public.portal_get_checklist_item_response(p_portal_token text, p_item_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking_id text;
  v_response_text text;
begin
  if p_portal_token is null or length(trim(p_portal_token)) < 20 then
    return '';
  end if;

  if p_item_id not in ('food-allergy-information', 'guest-count', 'linen-set-list', 'housing-list') then
    return '';
  end if;

  select id into v_booking_id
  from public.bookings
  where portal_token = trim(p_portal_token)
    and not public.portal_booking_is_cancelled(status, date_of_cancellation, raw_data)
  limit 1;

  if v_booking_id is null then
    return '';
  end if;

  select coalesce(response_text, '') into v_response_text
  from public.portal_checklist_items
  where booking_id = v_booking_id
    and item_id = p_item_id
    and guest_action = 'mark_ready'
  limit 1;

  return coalesce(v_response_text, '');
end;
$$;

create or replace function public.portal_submit_checklist_item_response(p_portal_token text, p_item_id text, p_response_text text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking_id text;
  v_clean_response text;
  v_rows integer := 0;
begin
  if p_portal_token is null or length(trim(p_portal_token)) < 20 then
    return null;
  end if;

  if p_item_id not in ('food-allergy-information', 'guest-count', 'linen-set-list', 'housing-list') then
    return null;
  end if;

  v_clean_response := trim(coalesce(p_response_text, ''));

  if length(v_clean_response) = 0 then
    return null;
  end if;

  select id into v_booking_id
  from public.bookings
  where portal_token = trim(p_portal_token)
    and not public.portal_booking_is_cancelled(status, date_of_cancellation, raw_data)
  limit 1;

  if v_booking_id is null then
    return null;
  end if;

  update public.portal_checklist_items
  set response_text = v_clean_response, status = 'needsReview', last_changed_at = now(), updated_at = now()
  where booking_id = v_booking_id
    and item_id = p_item_id
    and guest_action = 'mark_ready'
    and status <> 'completed';

  -- Nothing saved (for example staff confirmed the task meanwhile): say so (INT-09).
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return null;
  end if;

  return public.get_portal_record(p_portal_token);
end;
$$;
