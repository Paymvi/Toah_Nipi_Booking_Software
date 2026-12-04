-- Draft bookings: Create Booking forms saved before staff have every required
-- detail. Review before running; safe to run more than once. Run in the SQL
-- editor, never `db push`.
--
-- Requires the base setup in src/docs/SQL_SETUP.md (the bookings table, the
-- set_updated_at() trigger function and the Script 05 role helpers).
--
-- Why a separate table, not a "Draft" status on bookings:
--   * a row inserted into bookings gets a guest portal_token at once (column
--     default), so a draft there would be reachable from the guest portal;
--   * the portal email scheduler, staff app RPCs, Group Map, calendars,
--     reports, occupancy and contacts all read bookings directly. Keeping
--     drafts out of that table means none of them can count, email, show or
--     reserve lodging for a draft, whatever they filter on.
-- A draft holds the Create Booking form as it was left (form, jsonb). Empty
-- fields stay empty; nothing is filled with placeholders.
--
-- One record, one id: a draft's id becomes its booking's id.
-- complete_booking_draft() removes the draft and inserts the booking in one
-- transaction, so a draft can never turn into two bookings and a completed
-- draft can't linger beside its booking. Restoring a backup never brings back
-- a draft that has since become a booking (booking_drafts_skip_completed).
--
-- Who may do what (enforced here; the UI only mirrors it)
--   Read:   active office staff (admin, staff, viewer).
--   Create, edit, delete, complete: admin and staff (can_manage_bookings).
--   Guests (anon) and limited staff app accounts see nothing.
--   Completing also needs the bookings INSERT policy, because the function
--   runs with the caller's rights (security invoker).
--
-- Rollback (deletes every unfinished draft; bookings are unaffected):
--   drop function if exists public.complete_booking_draft(text, timestamptz, jsonb);
--   drop table if exists public.booking_drafts;
--   drop function if exists public.booking_drafts_skip_completed();

do $$
begin
  if to_regclass('public.bookings') is null
     or to_regprocedure('public.set_updated_at()') is null
     or to_regprocedure('public.is_active_staff()') is null
     or to_regprocedure('public.can_manage_bookings()') is null then
    raise exception 'The base setup is missing. Run src/docs/SQL_SETUP.md first.';
  end if;
end $$;

-- 1. Table --------------------------------------------------------------------

create table if not exists public.booking_drafts (
  id text primary key check (char_length(id) between 1 and 200),
  form jsonb not null check (jsonb_typeof(form) = 'object' and octet_length(form::text) <= 1000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists booking_drafts_updated_at_idx on public.booking_drafts (updated_at desc);

-- updated_at is the version two editors are checked against (like bookings).
drop trigger if exists set_booking_drafts_updated_at on public.booking_drafts;
create trigger set_booking_drafts_updated_at
before update on public.booking_drafts
for each row execute function public.set_updated_at();

-- A draft whose id is already a booking was completed: never add it again
-- (a backup restored after completion would otherwise bring it back).
create or replace function public.booking_drafts_skip_completed()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (select 1 from public.bookings where id = new.id) then
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists booking_drafts_skip_completed on public.booking_drafts;
create trigger booking_drafts_skip_completed
before insert on public.booking_drafts
for each row execute function public.booking_drafts_skip_completed();

-- 2. Access -------------------------------------------------------------------

alter table public.booking_drafts enable row level security;

revoke all on public.booking_drafts from public, anon, authenticated;
grant select, insert, update, delete on public.booking_drafts to authenticated;

drop policy if exists "Active staff can read booking drafts" on public.booking_drafts;
create policy "Active staff can read booking drafts"
on public.booking_drafts for select to authenticated
using (public.is_active_staff());

drop policy if exists "Staff can add booking drafts" on public.booking_drafts;
create policy "Staff can add booking drafts"
on public.booking_drafts for insert to authenticated
with check (public.can_manage_bookings());

drop policy if exists "Staff can edit booking drafts" on public.booking_drafts;
create policy "Staff can edit booking drafts"
on public.booking_drafts for update to authenticated
using (public.can_manage_bookings())
with check (public.can_manage_bookings());

-- Unlike bookings (admin only), staff may delete drafts: a draft has no guest,
-- portal, email or signing history to lose.
drop policy if exists "Staff can delete booking drafts" on public.booking_drafts;
create policy "Staff can delete booking drafts"
on public.booking_drafts for delete to authenticated
using (public.can_manage_bookings());

-- 3. Completing a draft ---------------------------------------------------------

/*
  p_booking is the bookings row the app built (bookingToDbRow), after the app
  ran the normal booking validation and lodging checks. p_updated_at is the
  draft version the editor loaded: if anyone saved the draft since, nothing
  happens (40001). If a booking with this id already exists, the insert fails
  (23505) and the draft is kept. Columns the row leaves out keep their
  defaults, so the new booking gets its own portal_token and created_at.
*/
create or replace function public.complete_booking_draft(
  p_draft_id text,
  p_updated_at timestamptz,
  p_booking jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_columns text;
  v_booking jsonb;
begin
  if coalesce(public.can_manage_bookings(), false) is not true then
    raise exception 'Only office staff can complete draft bookings.' using errcode = '42501';
  end if;
  if p_booking is null or jsonb_typeof(p_booking) <> 'object' then
    raise exception 'The booking to save is missing.' using errcode = '22023';
  end if;

  delete from public.booking_drafts where id = p_draft_id and updated_at = p_updated_at;
  if not found then
    if exists (select 1 from public.booking_drafts where id = p_draft_id) then
      raise exception 'Someone else saved this draft after you opened it. Nothing was completed.'
        using errcode = '40001';
    end if;
    raise exception 'This draft no longer exists. It may have been completed or deleted by someone else.'
      using errcode = 'P0002';
  end if;

  -- The booking keeps the draft's id; the database issues its portal link and creation time.
  p_booking := (p_booking - 'portal_token' - 'created_at') || jsonb_build_object('id', p_draft_id);

  select string_agg(quote_ident(a.attname), ', ' order by a.attnum)
  into v_columns
  from pg_attribute a
  where a.attrelid = 'public.bookings'::regclass
    and a.attnum > 0
    and not a.attisdropped
    and a.attgenerated = ''
    and p_booking ? a.attname;

  execute format(
    'insert into public.bookings as b (%1$s) select %1$s from jsonb_populate_record(null::public.bookings, $1) returning to_jsonb(b.*)',
    v_columns
  )
  into v_booking
  using p_booking;

  return v_booking;
end;
$$;

revoke all on function public.complete_booking_draft(text, timestamptz, jsonb) from public, anon;
grant execute on function public.complete_booking_draft(text, timestamptz, jsonb) to authenticated;

notify pgrst, 'reload schema';
