-- Supabase test-only fixtures in an explicit rollback transaction. Codex, 2026-10-02.
-- No real user rows are modified. Fixed test IDs must be unused or this test fails safely.
BEGIN;
INSERT INTO organizations(id,name,type,approval_status) VALUES
('10000000-0000-4000-8000-000000000001','TEST ONLY rollback StayServe A','restaurant','active'),
('10000000-0000-4000-8000-000000000002','TEST ONLY rollback StayServe B','restaurant','active');
INSERT INTO messes(id,org_id,name) VALUES
('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','TEST ONLY rollback Property A'),
('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','TEST ONLY rollback Property B');
DO $$
DECLARE org UUID:='10000000-0000-4000-8000-000000000001'; actor UUID;
 room hotel_rooms; stay hotel_stays; menu UUID; foreign_menu UUID; ordered service_orders; replay service_orders; collected stay_folio_payments;
 cart JSONB; available INTEGER; count_before BIGINT; subscription product_subscriptions;
BEGIN
 SELECT id INTO actor FROM profiles LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'A profile is required to exercise the settlement actor foreign key'; END IF;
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
 ASSERT (SELECT revision FROM service_menu_items WHERE id=menu)=1,'order must increment menu revision once';
 UPDATE service_menu_items SET available_servings=100 WHERE id=menu AND revision=0;
 GET DIAGNOSTICS count_before=ROW_COUNT;
 ASSERT count_before=0,'stale restock overwrote guest deduction';
 ASSERT (SELECT available_servings FROM service_menu_items WHERE id=menu)=3,'stale edit changed stock';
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
 ASSERT (SELECT count(*) FROM stay_folio_payments WHERE org_id=org)=1,'duplicate settlement';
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
ROLLBACK;
