-- New auth identities and labelled business fixtures exist ONLY inside this rollback.
-- No Auth API or mail endpoint is called. Author: Codex, 2026-10-02.
BEGIN;
DO $$
DECLARE org UUID:=gen_random_uuid(); other_org UUID:=gen_random_uuid(); actor UUID:=gen_random_uuid();
 guest UUID:=gen_random_uuid(); foreign_user UUID:=gen_random_uuid(); loc UUID:=gen_random_uuid(); chosen UUID:=gen_random_uuid();
 recipient TEXT:=gen_random_uuid()::TEXT||'@example.invalid'; foreign_email TEXT:=gen_random_uuid()::TEXT||'@example.invalid'; invitation JSONB;
BEGIN
 INSERT INTO organizations(id,name,type,approval_status) VALUES(org,'TEST ONLY invitation A','mess','active'),(other_org,'TEST ONLY invitation B','mess','active');
 INSERT INTO profiles(id,org_id,name) VALUES(actor,org,'TEST ONLY inviting owner');
 UPDATE organizations SET owner_id=actor WHERE id=org;
 INSERT INTO messes(id,org_id,name) VALUES(loc,org,'TEST ONLY staff location');
 INSERT INTO roles(id,org_id,name) VALUES(chosen,org,'manager');
 INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data,created_at,updated_at) VALUES
 (guest,recipient,NULL,'{"staff_signup":true}',now(),now()),(foreign_user,foreign_email,now(),'{}',now(),now());
 invitation:=create_staff_invitation(org,actor,loc,chosen,recipient,'TEST ONLY invited staff',repeat('a',64));
 BEGIN PERFORM accept_staff_invitation(repeat('a',64),foreign_user);RAISE EXCEPTION 'wrong email accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%INVITED_EMAIL_REQUIRED%' THEN RAISE; END IF; END;
 BEGIN PERFORM accept_staff_invitation(repeat('a',64),guest);RAISE EXCEPTION 'unconfirmed email accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%INVITED_EMAIL_REQUIRED%' THEN RAISE; END IF; END;
 ASSERT NOT EXISTS(SELECT 1 FROM profiles WHERE id=guest),'failed activation created a profile';
 UPDATE auth.users SET email_confirmed_at=now(),banned_until=now()+interval '1 day' WHERE id=guest;
 BEGIN PERFORM accept_staff_invitation(repeat('a',64),guest);RAISE EXCEPTION 'banned identity accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%INVITED_EMAIL_REQUIRED%' THEN RAISE; END IF; END;
 UPDATE auth.users SET banned_until=NULL WHERE id=guest;
 PERFORM accept_staff_invitation(repeat('a',64),guest);
 PERFORM accept_staff_invitation(repeat('a',64),guest);
 ASSERT (SELECT org_id FROM profiles WHERE id=guest)=org,'identity linked to wrong account';
 ASSERT (SELECT count(*) FROM user_mess_roles WHERE user_id=guest AND mess_id=loc)=1,'replay duplicated role';
 ASSERT (SELECT count(*) FROM team_role_events WHERE org_id=org)=1,'replay duplicated audit';
 ASSERT (SELECT status FROM staff_invitations WHERE id=(invitation->>'id')::UUID)='accepted','acceptance not recorded';
 INSERT INTO profiles(id,org_id,name,email) VALUES(foreign_user,other_org,'TEST ONLY foreign identity',foreign_email);
 invitation:=create_staff_invitation(org,actor,loc,chosen,foreign_email,'TEST ONLY conflict',repeat('b',64));
 BEGIN PERFORM accept_staff_invitation(repeat('b',64),foreign_user);RAISE EXCEPTION 'foreign account reassigned';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%ACCOUNT_ALREADY_ATTACHED%' THEN RAISE; END IF; END;
 PERFORM revoke_staff_invitation(org,actor,(invitation->>'id')::UUID);
 BEGIN PERFORM accept_staff_invitation(repeat('b',64),foreign_user);RAISE EXCEPTION 'revoked invitation accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%INVITATION_INVALID%' THEN RAISE; END IF; END;
 invitation:=create_staff_invitation(org,actor,loc,chosen,foreign_email,'TEST ONLY expired',repeat('c',64));
 UPDATE staff_invitations SET expires_at=now()-interval '1 second' WHERE id=(invitation->>'id')::UUID;
 BEGIN PERFORM accept_staff_invitation(repeat('c',64),foreign_user);RAISE EXCEPTION 'expired invitation accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%INVITATION_INVALID%' THEN RAISE; END IF; END;
 ASSERT (SELECT org_id FROM profiles WHERE id=foreign_user)=other_org,'foreign profile changed';
 ASSERT NOT has_function_privilege('authenticated','public.accept_staff_invitation(text,uuid)','EXECUTE'),'direct invitation RPC escalation';
END; $$;
ROLLBACK;
