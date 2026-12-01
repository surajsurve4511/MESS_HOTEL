-- Real trigger/RPC assertions with synthetic rollback fixtures; no email or customer writes.
-- Author: Codex, 2026-10-02.
BEGIN;
DO $$
DECLARE actor UUID:=gen_random_uuid(); stranger UUID:=gen_random_uuid(); org UUID; foreign_org UUID; site UUID:=gen_random_uuid();
 foreign_site UUID:=gen_random_uuid(); inactive_site UUID:=gen_random_uuid();
 other_site UUID:=gen_random_uuid(); receipt JSONB; replay JSONB; key UUID:=gen_random_uuid();
 member UUID:=gen_random_uuid(); invoice UUID:=gen_random_uuid(); order_id UUID:=gen_random_uuid(); room UUID:=gen_random_uuid();
 stay UUID:=gen_random_uuid(); service UUID:=gen_random_uuid(); rest UUID:=gen_random_uuid(); statement TEXT;
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES(actor,actor::TEXT||'@example.invalid',now(),
  jsonb_build_object('name','TEST ONLY closing owner','org_name','TEST ONLY closing business','business_tag','tst-'||actor,'product','mess'));
 org:=(public.bootstrap_owner_workspace(actor)->>'org_id')::UUID;
 INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES(stranger,stranger::TEXT||'@example.invalid',now(),
  jsonb_build_object('name','TEST ONLY other owner','org_name','TEST ONLY other business','business_tag','tst-'||stranger,'product','restaurant'));
 foreign_org:=(public.bootstrap_owner_workspace(stranger)->>'org_id')::UUID;
 INSERT INTO public.messes(id,org_id,name) VALUES(foreign_site,foreign_org,'TEST ONLY foreign location');
 INSERT INTO public.messes(id,org_id,name) VALUES(site,org,'TEST ONLY closing'),(other_site,org,'TEST ONLY active');
 INSERT INTO public.messes(id,org_id,name,is_active) VALUES(inactive_site,org,'TEST ONLY inactive',false);
 BEGIN PERFORM public.begin_location_closing(org,stranger,site,key,'TEST ONLY closure'); RAISE EXCEPTION 'TEST unauthorized closing succeeded';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'OWNER_REQUIRED' THEN RAISE; END IF; END;
 BEGIN PERFORM public.begin_location_closing(org,actor,foreign_site,key,'TEST ONLY cross-business attempt'); RAISE EXCEPTION 'TEST foreign location closed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'LOCATION_NOT_FOUND' THEN RAISE; END IF; END;
 BEGIN PERFORM public.begin_location_closing(org,actor,inactive_site,key,'TEST ONLY inactive attempt'); RAISE EXCEPTION 'TEST inactive location reinterpreted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'LOCATION_INACTIVE' THEN RAISE; END IF; END;
 BEGIN PERFORM public.begin_location_closing(org,actor,site,key,'no'); RAISE EXCEPTION 'TEST invalid reason accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CLOSURE_REASON_REQUIRED' THEN RAISE; END IF; END;
 INSERT INTO public.pos_orders(id,mess_id,total_amount,status,payment_method) VALUES(order_id,site,100,'preparing','cash');
 BEGIN PERFORM public.begin_location_closing(org,actor,site,key,'TEST ONLY closure'); RAISE EXCEPTION 'TEST incomplete order was stranded';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'ORDER_SNAPSHOT_INCOMPLETE' THEN RAISE; END IF; END;
 ASSERT (SELECT lifecycle_state='active' FROM public.messes WHERE id=site),'failed closing changed state';
 ASSERT NOT EXISTS(SELECT 1 FROM public.location_lifecycle_events WHERE mess_id=site),'failed closing left a receipt';
 INSERT INTO public.pos_order_items(order_id,qty,unit_price,subtotal) VALUES(order_id,1,100,100);
 INSERT INTO public.restaurant_orders(id,mess_id,order_number,status,payment_status,subtotal,total_amount)
 VALUES(rest,site,'TEST ONLY closing restaurant','confirmed','unpaid',100,105);
 INSERT INTO public.restaurant_order_items(order_id,quantity,unit_price,subtotal,status) VALUES(rest,1,100,100,'pending');
 INSERT INTO public.subscribers(id,mess_id,status,balance_credits,start_date,end_date) VALUES(member,site,'active',4,current_date,current_date+10);
 INSERT INTO public.invoices(id,mess_id,amount_due,status) VALUES(invoice,site,100,'generated');
 INSERT INTO public.hotel_rooms(id,org_id,mess_id,room_number) VALUES(room,org,site,'TEST ONLY 1');
 INSERT INTO public.hotel_stays(id,org_id,room_id,status,guest_name,guest_token_hash,expires_at)
 VALUES(stay,org,room,'active','TEST ONLY guest',repeat('a',64),now()+interval '1 day');
 INSERT INTO public.service_orders(id,org_id,mess_id,stay_id,status,total_paise,idempotency_key,request_items)
 VALUES(service,org,site,stay,'accepted',100,gen_random_uuid(),'[]');
 receipt:=public.begin_location_closing(org,actor,site,key,'TEST ONLY closure');
 ASSERT receipt->>'state'='closing' AND receipt->>'canArchive'='false','closing receipt grants wrong state';
 replay:=public.begin_location_closing(org,actor,site,key,'TEST ONLY closure');
 ASSERT replay->>'replayed'='true' AND replay->>'eventId'=receipt->>'eventId','retry duplicated closing';
 ASSERT (SELECT count(*) FROM public.location_lifecycle_events WHERE mess_id=site)=1,'multiple closure receipts';
 BEGIN PERFORM public.begin_location_closing(org,actor,site,key,'TEST ONLY changed reason'); RAISE EXCEPTION 'TEST key rebound';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'IDEMPOTENCY_CONFLICT' THEN RAISE; END IF; END;
 BEGIN UPDATE public.messes SET lifecycle_state='active' WHERE id=site; RAISE EXCEPTION 'TEST silent reopen';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'LOCATION_LIFECYCLE_REQUIRED' THEN RAISE; END IF; END;
 -- Each root/item write must use the shared serialized guard, even outside the API.
 FOREACH statement IN ARRAY ARRAY[
  format('INSERT INTO public.subscribers(mess_id,status) VALUES(%L,''active'')',site),
  format('INSERT INTO public.pos_orders(mess_id,status) VALUES(%L,''preparing'')',site),
  format('INSERT INTO public.restaurant_orders(mess_id,status) VALUES(%L,''confirmed'')',site),
  format('INSERT INTO public.service_orders(org_id,mess_id,stay_id,status,total_paise,idempotency_key,request_items) VALUES(%L,%L,%L,''submitted'',100,%L,''[]'')',org,site,stay,gen_random_uuid()),
  format('INSERT INTO public.table_sessions(mess_id,is_active,expires_at) VALUES(%L,true,now()+interval ''1 day'')',site),
  format('INSERT INTO public.table_reservations(mess_id,status) VALUES(%L,''confirmed'')',site),
  format('INSERT INTO public.dispatch_orders(org_id,to_mess_id,status) VALUES(%L,%L,''pending'')',org,site),
  format('INSERT INTO public.subscription_plans(mess_id,name) VALUES(%L,''TEST ONLY plan'')',site),
  format('INSERT INTO public.pos_order_items(order_id,qty,unit_price,subtotal) VALUES(%L,1,100,100)',order_id),
  format('INSERT INTO public.restaurant_order_items(order_id,quantity,unit_price,subtotal) VALUES(%L,1,100,100)',rest),
  format('INSERT INTO public.service_order_items(order_id,quantity,unit_price_paise) VALUES(%L,1,100)',service),
  format('INSERT INTO public.hotel_stays(org_id,room_id,status,guest_name,guest_token_hash,expires_at) VALUES(%L,%L,''active'',''TEST ONLY denied guest'',%L,now()+interval ''1 day'')',org,room,repeat('b',64)),
  format('UPDATE public.subscribers SET end_date=end_date+30 WHERE id=%L',member),
  format('UPDATE public.pos_orders SET total_amount=200 WHERE id=%L',order_id),
  format('UPDATE public.restaurant_order_items SET quantity=2 WHERE order_id=%L',rest),
  format('UPDATE public.hotel_stays SET expires_at=expires_at+interval ''1 day'' WHERE id=%L',stay)
 ] LOOP
  BEGIN EXECUTE statement; RAISE EXCEPTION 'TEST new commitment allowed: %',statement;
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'LOCATION_CLOSING' THEN RAISE; END IF; END;
 END LOOP;
 UPDATE public.pos_orders SET status='completed' WHERE id=order_id;
 UPDATE public.service_orders SET status='delivered' WHERE id=service;
 UPDATE public.restaurant_order_items i SET status='ready' WHERE i.order_id=rest;
 UPDATE public.restaurant_orders SET status='completed',payment_status='paid' WHERE id=rest;
 INSERT INTO public.payments(invoice_id,amount) VALUES(invoice,100);
 INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,status) VALUES(member,site,'present');
 UPDATE public.subscribers SET status='cancelled' WHERE id=member;
 UPDATE public.hotel_stays SET status='checked_out' WHERE id=stay;
 ASSERT (SELECT balance_credits=4 FROM public.subscribers WHERE id=member),'closing erased member credits';
 ASSERT (SELECT count(*) FROM public.payments WHERE invoice_id=invoice)=1,'closing blocked settlement';
 FOREACH statement IN ARRAY ARRAY[
  format('DELETE FROM public.subscribers WHERE id=%L',member),format('DELETE FROM public.invoices WHERE id=%L',invoice),
  format('DELETE FROM public.payments WHERE invoice_id=%L',invoice),format('DELETE FROM public.messes WHERE id=%L',site)
 ] LOOP
  BEGIN EXECUTE statement; RAISE EXCEPTION 'TEST history deletion allowed';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'RECORD_DELETION_DISABLED' THEN RAISE; END IF; END;
 END LOOP;
 INSERT INTO public.subscribers(mess_id,status) VALUES(other_site,'active');
 ASSERT (public.location_closure_checklist(org,actor,site)->>'canArchive')='false','zero/closed checklist enabled archive';
 ASSERT NOT has_function_privilege('authenticated','public.begin_location_closing(uuid,uuid,uuid,uuid,text)','EXECUTE'),'client can forge closure actor';
 ASSERT has_function_privilege('service_role','public.begin_location_closing(uuid,uuid,uuid,uuid,text)','EXECUTE'),'API cannot call closure';
 ASSERT NOT has_table_privilege('service_role','public.location_lifecycle_events','INSERT'),'service can forge closure receipt';
END $$;
ROLLBACK;
