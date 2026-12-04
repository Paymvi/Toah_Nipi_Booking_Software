-- CF-1 (Cloudflare security audit 2026-11-26). Review before running; safe to run more than once.
--
-- Three admin-only functions check `if not public.is_staff_admin() then raise`.
-- If is_staff_admin() ever returns NULL (an old Script 05, or helpers installed
-- out of order), that check does not raise and a non-staff account gets through.
-- 20261110000100 already makes the helper return false; this closes the same gap
-- in the functions themselves.
--
-- Only the check line changes. Each function's live definition is read and
-- reinstalled with `create or replace`, so the rest of its body, its owner and
-- its grants stay as they are live. A function already patched is skipped.
--
-- Rollback: not needed; the only behaviour change is that NULL now means "no".

do $$
declare
  v_fn regprocedure;
  v_def text;
  v_bare constant text := 'if not public.is_staff_admin() then';
  v_safe constant text := 'if not coalesce(public.is_staff_admin(), false) then';
begin
  foreach v_fn in array array[
    'public.staff_app_admin_list()'::regprocedure,
    'public.staff_app_admin_set_access(text,text,text,text[],boolean)'::regprocedure,
    'public.staff_app_restore_change_log(jsonb)'::regprocedure
  ] loop
    v_def := pg_get_functiondef(v_fn);
    if position(v_safe in v_def) > 0 then
      raise notice '% already patched, skipped', v_fn;
    elsif position(v_bare in v_def) > 0 then
      execute replace(v_def, v_bare, v_safe);
      raise notice '% patched', v_fn;
    else
      raise exception '% has neither the old nor the new admin check; review it by hand', v_fn;
    end if;
  end loop;
end $$;

-- Verify (read-only; expect true, true, true):
--   select position('coalesce(public.is_staff_admin(), false)' in pg_get_functiondef(f::regprocedure)) > 0
--   from unnest(array['public.staff_app_admin_list()',
--                     'public.staff_app_admin_set_access(text,text,text,text[],boolean)',
--                     'public.staff_app_restore_change_log(jsonb)']) f;
