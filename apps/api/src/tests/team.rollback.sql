-- Test-only team fixtures; all rows roll back. Codex, 2026-10-02.
BEGIN;
DO $$
DECLARE a UUID:=gen_random_uuid(); b UUID:=gen_random_uuid(); actor UUID:=gen_random_uuid();
 member_id UUID:=gen_random_uuid(); foreign_id UUID:=gen_random_uuid(); location_id UUID:=gen_random_uuid();
 chosen_id UUID:=gen_random_uuid(); foreign_role UUID:=gen_random_uuid(); protected_role UUID:=gen_random_uuid();
BEGIN
 INSERT INTO organizations(id,name,type,approval_status) VALUES(a,'TEST ONLY rollback Team A','mess','active'),(b,'TEST ONLY rollback Team B','mess','active');
 INSERT INTO profiles(id,org_id,name) VALUES(actor,a,'TEST ONLY owner'),(member_id,a,'TEST ONLY member'),(foreign_id,b,'TEST ONLY foreign member');
 UPDATE organizations SET owner_id=actor WHERE id=a;
 INSERT INTO messes(id,org_id,name) VALUES(location_id,a,'TEST ONLY role location');
 INSERT INTO roles(id,org_id,name) VALUES(chosen_id,a,'manager'),(foreign_role,b,'manager'),(protected_role,a,'owner');
 PERFORM assign_team_role(a,actor,member_id,location_id,chosen_id);
 PERFORM assign_team_role(a,actor,member_id,location_id,chosen_id);
 ASSERT (SELECT count(*) FROM user_mess_roles WHERE user_id=member_id AND mess_id=location_id)=1,'duplicate assignment';
 ASSERT (SELECT count(*) FROM team_role_events WHERE org_id=a)=1,'duplicate audit event';
 BEGIN PERFORM assign_team_role(a,member_id,member_id,location_id,chosen_id);RAISE EXCEPTION 'non-owner escalated role';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%OWNER_REQUIRED%' THEN RAISE; END IF; END;
 BEGIN PERFORM assign_team_role(a,actor,foreign_id,location_id,chosen_id);RAISE EXCEPTION 'foreign member assigned';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%MEMBER_NOT_FOUND%' THEN RAISE; END IF; END;
 BEGIN PERFORM assign_team_role(a,actor,member_id,location_id,foreign_role);RAISE EXCEPTION 'foreign role assigned';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%ROLE_NOT_ALLOWED%' THEN RAISE; END IF; END;
 BEGIN PERFORM assign_team_role(a,actor,actor,location_id,chosen_id);RAISE EXCEPTION 'owner role changed';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%OWNER_ROLE_PROTECTED%' THEN RAISE; END IF; END;
 BEGIN PERFORM assign_team_role(a,actor,member_id,location_id,protected_role);RAISE EXCEPTION 'protected role assigned';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%ROLE_NOT_ALLOWED%' THEN RAISE; END IF; END;
 ASSERT NOT has_function_privilege('authenticated','public.assign_team_role(uuid,uuid,uuid,uuid,uuid)','EXECUTE'),'direct RPC privilege escalation';
END; $$;
ROLLBACK;
