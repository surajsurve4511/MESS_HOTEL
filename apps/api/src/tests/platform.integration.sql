-- Isolated PostgreSQL fixture ONLY. Never execute against an existing app database.
-- Author: Codex, 2026-10-01. psql -v ON_ERROR_STOP=1 -f this-file.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql AS 'SELECT NULL::UUID';
CREATE TABLE public.organizations(id UUID PRIMARY KEY,owner_id UUID,type TEXT,approval_status TEXT);
CREATE TABLE public.profiles(id UUID PRIMARY KEY,org_id UUID REFERENCES organizations(id));
CREATE TABLE public.messes(id UUID PRIMARY KEY,org_id UUID REFERENCES organizations(id));
CREATE TABLE public.saas_subscriptions(org_id UUID,plan_name TEXT,status TEXT,current_period_end TIMESTAMPTZ);
\ir ../migrations/016_subscription_products.sql
\ir ../migrations/017_room_service.sql

INSERT INTO organizations VALUES('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','restaurant','active'),
('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','restaurant','active');
INSERT INTO profiles VALUES('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');
INSERT INTO messes VALUES('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),
('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002');

DO $$
DECLARE org UUID:='10000000-0000-4000-8000-000000000001'; actor UUID:='20000000-0000-4000-8000-000000000001';
 room hotel_rooms; stay hotel_stays; menu UUID; foreign_menu UUID; ordered service_orders; replay service_orders; collected stay_folio_payments;
 cart JSONB; available INTEGER; count_before BIGINT; subscription product_subscriptions;
BEGIN
 subscription:=start_product_trial(org,'room_service',14);
 ASSERT subscription.status='trial','trial not started';
 BEGIN PERFORM start_product_trial(org,'room_service',14);RAISE EXCEPTION 'repeated trial accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%TRIAL_ALREADY_USED%' THEN RAISE; END IF; END;
 room:=stayserve_add_room(org,'30000000-0000-4000-8000-000000000001','204',30);
 BEGIN PERFORM stayserve_add_room(org,'30000000-0000-4000-8000-000000000002','205',30);RAISE EXCEPTION 'cross tenant room accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%ROOM_NOT_FOUND%' THEN RAISE; END IF; END;
 stay:=stayserve_check_in(org,room.id,'Test Guest',repeat('a',64),now()+interval '2 days');
 BEGIN PERFORM stayserve_check_in(org,room.id,'Other Guest',repeat('b',64),now()+interval '2 days');RAISE EXCEPTION 'occupied room accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 INSERT INTO service_menu_items(org_id,mess_id,name,price_paise,available_servings) VALUES(org,room.mess_id,'Thali',25000,5) RETURNING id INTO menu;
 INSERT INTO service_menu_items(org_id,mess_id,name,price_paise,available_servings) VALUES('10000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','Foreign',1,5) RETURNING id INTO foreign_menu;
 cart:=jsonb_build_array(jsonb_build_object('id',menu,'quantity',2));
 ordered:=stayserve_place_order(repeat('a',64),'40000000-0000-4000-8000-000000000001',cart);
 replay:=stayserve_place_order(repeat('a',64),'40000000-0000-4000-8000-000000000001',cart);
 ASSERT ordered.id=replay.id AND ordered.total_paise=50000,'replay or price incorrect';
 SELECT available_servings INTO available FROM service_menu_items WHERE id=menu;
 ASSERT available=3,'duplicate stock deduction';
 BEGIN PERFORM stayserve_place_order(repeat('a',64),'40000000-0000-4000-8000-000000000001',jsonb_build_array(jsonb_build_object('id',menu,'quantity',1)));RAISE EXCEPTION 'different replay accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%IDEMPOTENCY_CONFLICT%' THEN RAISE; END IF; END;
 SELECT count(*) INTO count_before FROM service_orders;
 BEGIN PERFORM stayserve_place_order(repeat('a',64),gen_random_uuid(),jsonb_build_array(jsonb_build_object('id',menu,'quantity',1),jsonb_build_object('id',foreign_menu,'quantity',1)));RAISE EXCEPTION 'foreign dish accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%ITEM_UNAVAILABLE%' THEN RAISE; END IF; END;
 ASSERT (SELECT count(*) FROM service_orders)=count_before,'failed cart left a partial order';
 ASSERT (SELECT available_servings FROM service_menu_items WHERE id=menu)=3,'failed cart consumed stock';
 BEGIN PERFORM stayserve_transition(org,actor,ordered.id,'delivered');RAISE EXCEPTION 'skipped kitchen states';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%INVALID_TRANSITION%' THEN RAISE; END IF; END;
 BEGIN PERFORM stayserve_check_out(org,stay.id);RAISE EXCEPTION 'pending checkout accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%ORDERS_PENDING%' THEN RAISE; END IF; END;
 PERFORM stayserve_transition(org,actor,ordered.id,'accepted');
 PERFORM stayserve_transition(org,actor,ordered.id,'preparing');
 PERFORM stayserve_transition(org,actor,ordered.id,'out_for_delivery');
 PERFORM stayserve_transition(org,actor,ordered.id,'delivered');
 BEGIN PERFORM stayserve_check_out(org,stay.id);RAISE EXCEPTION 'unpaid checkout accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%FOLIO_UNSETTLED%' THEN RAISE; END IF; END;
 BEGIN PERFORM stayserve_settle(org,actor,stay.id,gen_random_uuid(),1,'cash',NULL);RAISE EXCEPTION 'wrong amount accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%AMOUNT_MISMATCH%' THEN RAISE; END IF; END;
 collected:=stayserve_settle(org,actor,stay.id,'50000000-0000-4000-8000-000000000001',50000,'cash',NULL);
 PERFORM stayserve_settle(org,actor,stay.id,'50000000-0000-4000-8000-000000000001',50000,'cash',NULL);
 ASSERT (SELECT count(*) FROM stay_folio_payments)=1,'duplicate settlement';
 ASSERT (SELECT due_paise FROM stayserve_balances(org) WHERE stay_id=stay.id)=0,'folio not settled';
 PERFORM stayserve_check_out(org,stay.id);
 BEGIN PERFORM stayserve_place_order(repeat('a',64),gen_random_uuid(),cart);RAISE EXCEPTION 'ended stay ordered';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%STAY_INACTIVE%' THEN RAISE; END IF; END;
 stay:=stayserve_check_in(org,room.id,'Next Guest',repeat('c',64),now()+interval '2 days');
 ordered:=stayserve_place_order(repeat('c',64),gen_random_uuid(),jsonb_build_array(jsonb_build_object('id',menu,'quantity',1)));
 PERFORM stayserve_transition(org,actor,ordered.id,'cancelled');
 PERFORM stayserve_transition(org,actor,ordered.id,'cancelled');
 ASSERT (SELECT available_servings FROM service_menu_items WHERE id=menu)=3,'cancel replay restored stock twice';
 UPDATE product_subscriptions SET provider_subscription_id='sub_test' WHERE id=subscription.id;
 PERFORM apply_product_payment_event('sub_test','event_auth',NULL,'subscription.authenticated','authenticated',NULL,NULL,now());
 ASSERT (SELECT status FROM product_subscriptions WHERE id=subscription.id)='trial','authorization destroyed trial';
 PERFORM apply_product_payment_event('sub_test','event_charge','pay_test','subscription.charged','active',now()+interval '31 days',199900,now()+interval '1 second');
 PERFORM apply_product_payment_event('sub_test','event_charge','pay_test','subscription.charged','active',now()+interval '60 days',199900,now()+interval '1 second');
 ASSERT (SELECT current_period_end FROM product_subscriptions WHERE id=subscription.id)<now()+interval '32 days','duplicate charge extended period';
 PERFORM apply_product_payment_event('sub_test','event_old',NULL,'subscription.halted','halted',NULL,NULL,now()-interval '1 day');
 ASSERT (SELECT status FROM product_subscriptions WHERE id=subscription.id)='active','old webhook regressed state';
 ASSERT NOT has_function_privilege('authenticated','public.stayserve_place_order(text,uuid,jsonb)','EXECUTE'),'guest can call privileged order function';
 ASSERT NOT has_function_privilege('anon','public.start_product_trial(uuid,text,integer)','EXECUTE'),'anonymous trial escalation';
 RAISE NOTICE 'PASS: trials, tenant isolation, occupancy, replay, rollback, prices, kitchen transitions, folio, checkout, cancellation, webhook chronology, function privileges';
END; $$;
