-- Keep identity helpers available to authenticated RLS policies and the
-- workspace-context client RPC, but remove their implicit public execution.
-- The Express service role retains its existing explicit EXECUTE grants.
BEGIN;

REVOKE ALL ON FUNCTION public.auth_org_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.auth_mess_ids() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_profile_context() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.auth_org_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.auth_mess_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_profile_context() TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
