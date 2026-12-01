-- Synthetic fixed-pilot acceptance, always rolled back. Codex, 2026-10-16.
BEGIN;
DO $$ DECLARE actor UUID:=gen_random_uuid(); org UUID; site UUID:=gen_random_uuid(); plan UUID:=gen_random_uuid();
 req JSONB; receipt JSONB; member UUID; session UUID; redemption JSONB; key UUID:=gen_random_uuid(); inbox UUID; lease UUID; payload TEXT; second_member UUID; empty_site UUID:=gen_random_uuid(); archived JSONB; refund_site UUID:=gen_random_uuid(); refund_plan UUID:=gen_random_uuid(); purchase JSONB; refund_input JSONB; assurance JSONB; verified TIMESTAMPTZ; staff UUID:=gen_random_uuid(); role UUID; zone TEXT; local_day DATE;
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES(actor,actor::TEXT||'@example.invalid',now(),
 jsonb_build_object('name','TEST ONLY pilot','org_name','TEST ONLY pilot','business_tag','tst-'||actor,'product','mess'));
 org:=(public.bootstrap_owner_workspace(actor)->>'org_id')::UUID;
 UPDATE public.organizations SET approval_status='active' WHERE id=org;
 INSERT INTO public.messes(id,org_id,name) VALUES(site,org,'TEST ONLY pilot');
 INSERT INTO public.product_subscriptions(org_id,product_id,status,current_period_end) VALUES(org,'mess','trial',now()+interval '1 day');
 INSERT INTO public.subscription_plans(id,mess_id,name,price_monthly,price_per_meal,absence_credit,meals_included) VALUES(plan,site,'TEST ONLY fixed',3000,0,false,'["lunch"]');
 req:=jsonb_build_object('key',gen_random_uuid(),'messId',site,'planId',plan,'name','TEST ONLY member','phone','',
 'startsOn',(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE,'endsOn',(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE+30,'creditReason','TEST ONLY approved dues',
 'expectedTerms',jsonb_build_object('name','TEST ONLY fixed','pricePaise',300000,'meals',jsonb_build_array('lunch')));
 receipt:=public.create_fixed_member_contract(org,actor,req);member:=(receipt->>'subscriberId')::UUID;
 receipt:=public.configure_fixed_meal_session(org,actor,site,(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE,'lunch',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 minute',clock_timestamp()+interval '2 minutes');
 session:=(receipt->>'id')::UUID;
 PERFORM public.set_fixed_meal_participation(org,actor,site,session,member,gen_random_uuid(),false);
 ASSERT jsonb_array_length(public.fixed_meal_roster(session,clock_timestamp()))=0,'skip did not change preparation';
 BEGIN PERFORM public.redeem_fixed_member_meal(org,actor,site,member,session,key);RAISE EXCEPTION 'TEST skipped meal served';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'MEMBER_SKIPPED_SESSION' THEN RAISE; END IF; END;
 PERFORM public.set_fixed_meal_participation(org,actor,site,session,member,gen_random_uuid(),true);
 ASSERT jsonb_array_length(public.fixed_meal_roster(session,clock_timestamp()))=1,'participation did not restore preparation';
 ASSERT (SELECT price_paise FROM public.member_fixed_contracts WHERE subscriber_id=member)=300000,'skip repriced contract';
 redemption:=public.redeem_fixed_member_meal(org,actor,site,member,session,key);
 ASSERT NOT (redemption->>'late')::BOOLEAN,'early redemption marked late';
 ASSERT (public.redeem_fixed_member_meal(org,actor,site,member,session,key)->>'replayed')::BOOLEAN,'retry failed';
 ASSERT (public.redeem_fixed_member_meal(org,actor,site,member,session,gen_random_uuid())->>'alreadyRedeemed')::BOOLEAN,'duplicate served';
 ASSERT (SELECT count(*) FROM public.subscriber_attendance WHERE subscriber_id=member)=1,'duplicate attendance';
 BEGIN UPDATE public.subscriber_attendance SET status='absent' WHERE subscriber_id=member; RAISE EXCEPTION 'TEST mutable consumption';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_REDEMPTION_REQUIRED' THEN RAISE; END IF; END;
 -- Freeze at cutoff, then admit a newly eligible member only with bounded audited capacity.
 UPDATE public.mess_meal_sessions SET cutoff_at=clock_timestamp(),late_capacity=1 WHERE id=session;
 ASSERT public.freeze_due_fixed_meal_sessions()>=1,'cutoff job failed to freeze';
 PERFORM public.read_fixed_meal_sessions(org,actor,site,(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE);
 ASSERT (SELECT jsonb_array_length(preparation_members) FROM public.mess_meal_sessions WHERE id=session)=1,'cutoff roster wrong';
 receipt:=public.create_fixed_member_contract(org,actor,req||jsonb_build_object('key',gen_random_uuid(),'name','TEST ONLY late member'));
 second_member:=(receipt->>'subscriberId')::UUID;
 BEGIN PERFORM public.redeem_fixed_member_meal(org,actor,site,second_member,session,gen_random_uuid()); RAISE EXCEPTION 'TEST missing late reason';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'LATE_ADMISSION_REASON_REQUIRED' THEN RAISE; END IF; END;
 redemption:=public.redeem_fixed_member_meal(org,actor,site,second_member,session,gen_random_uuid(),'TEST ONLY extra meal available');
 ASSERT (redemption->>'late')::BOOLEAN,'late arrival not counted';
 ASSERT (SELECT jsonb_array_length(preparation_members) FROM public.mess_meal_sessions WHERE id=session)=1,'late arrival changed preparation';
 receipt:=public.create_fixed_member_contract(org,actor,req||jsonb_build_object('key',gen_random_uuid(),'name','TEST ONLY over-capacity'));
 BEGIN PERFORM public.redeem_fixed_member_meal(org,actor,site,(receipt->>'subscriberId')::UUID,session,gen_random_uuid(),'TEST ONLY insufficient capacity'); RAISE EXCEPTION 'TEST capacity bypass';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'LATE_CAPACITY_EXHAUSTED' THEN RAISE; END IF; END;
 PERFORM public.close_fixed_meal_session(org,actor,site,session);
 BEGIN PERFORM public.set_fixed_meal_participation(org,actor,site,session,second_member,gen_random_uuid(),false); RAISE EXCEPTION 'TEST skip after cutoff';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'SESSION_CUTOFF_PASSED' THEN RAISE; END IF; END;
 INSERT INTO public.messes(id,org_id,name) VALUES(empty_site,org,'TEST ONLY empty closing site');
 PERFORM public.begin_location_closing(org,actor,empty_site,gen_random_uuid(),'TEST ONLY safe closeout');
 INSERT INTO public.profiles(id,org_id,name) VALUES(staff,org,'TEST ONLY closing staff');
 SELECT id INTO role FROM public.roles WHERE org_id=org AND name='staff';
 INSERT INTO public.user_mess_roles(user_id,mess_id,role_id) VALUES(staff,empty_site,role);
 INSERT INTO public.staff_invitations(id,org_id,created_by,mess_id,role_id,email,name,token_hash,status,expires_at)
 VALUES(gen_random_uuid(),org,actor,empty_site,role,'synthetic@example.invalid','TEST ONLY invitation',repeat('a',64),'pending',clock_timestamp()+interval '1 day');
 ASSERT NOT (public.fixed_location_closeout(org,actor,empty_site)->>'canArchive')::BOOLEAN,'staff obligations hidden';
 PERFORM public.resolve_fixed_location_access(org,actor,empty_site,gen_random_uuid(),'TEST ONLY staff closeout');
 ASSERT NOT EXISTS(SELECT 1 FROM public.user_mess_roles WHERE mess_id=empty_site AND user_id=staff),'staff access not revoked';
 ASSERT NOT EXISTS(SELECT 1 FROM public.staff_invitations WHERE mess_id=empty_site AND status='pending'),'pending invitation not revoked';
 ASSERT EXISTS(SELECT 1 FROM public.location_access_closeouts WHERE mess_id=empty_site),'access history missing';
 ASSERT (public.fixed_location_closeout(org,actor,empty_site)->>'canArchive')::BOOLEAN,'empty location blocked';
 archived:=public.archive_fixed_location(org,actor,empty_site,key,'TEST ONLY archive');
 ASSERT archived->>'state'='archived','archive not complete';
 ASSERT (public.archive_fixed_location(org,actor,empty_site,key,'TEST ONLY archive')->>'replayed')::BOOLEAN,'archive retry failed';
 ASSERT (SELECT NOT is_active AND lifecycle_state='archived' FROM public.messes WHERE id=empty_site),'archive still active';
 ASSERT public.read_fixed_meal_sessions(org,actor,empty_site,(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE)='[]'::JSONB,'archived session history inaccessible';
 ASSERT EXISTS(SELECT 1 FROM public.location_archive_receipts WHERE mess_id=empty_site),'archive audit missing';
 ASSERT public.read_fixed_member_statement(org,actor,member)->>'memberId'=member::TEXT,'statement wrong member';
 ASSERT NOT (public.fixed_location_closeout(org,actor,site)->>'canArchive')::BOOLEAN,'obligated archive allowed';
 BEGIN PERFORM public.redeem_fixed_member_meal(gen_random_uuid(),actor,site,member,session,key); RAISE EXCEPTION 'TEST tenant denial';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'MEAL_ACCESS_DENIED' THEN RAISE; END IF; END;
 payload:='{"event":"unknown.test","created_at":1}';
 inbox:=public.receive_payment_webhook('TEST-only-event',payload,repeat('a',64));
 ASSERT public.receive_payment_webhook('TEST-only-event',payload,repeat('a',64))=inbox,'inbox retry duplicated';
 PERFORM public.claim_payment_webhooks(); SELECT lease_token INTO lease FROM public.payment_events_inbox WHERE id=inbox;
 PERFORM public.complete_payment_webhook(inbox,lease,NULL);
 ASSERT (SELECT status FROM public.payment_events_inbox WHERE id=inbox)='processed','inbox not complete';
 -- Crash recovery: an expired lease is reclaimed; stale workers cannot finish it.
 inbox:=public.receive_payment_webhook('TEST-recovery',payload,repeat('b',64));
 PERFORM public.claim_payment_webhooks();SELECT lease_token INTO lease FROM public.payment_events_inbox WHERE id=inbox;
 UPDATE public.payment_events_inbox SET lease_until=clock_timestamp()-interval '1 second' WHERE id=inbox;
 PERFORM public.claim_payment_webhooks();
 BEGIN PERFORM public.complete_payment_webhook(inbox,lease,NULL); RAISE EXCEPTION 'TEST stale lease';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'WEBHOOK_LEASE_LOST' THEN RAISE; END IF; END;
 SELECT lease_token INTO lease FROM public.payment_events_inbox WHERE id=inbox;
 PERFORM public.fail_payment_webhook(inbox,lease);
 ASSERT (SELECT status='failed' AND lease_token IS NULL FROM public.payment_events_inbox WHERE id=inbox),'failed event lost';
 BEGIN PERFORM public.receive_payment_webhook('TEST-recovery',payload||' ',repeat('b',64));RAISE EXCEPTION 'TEST changed body';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'WEBHOOK_ID_CONFLICT' THEN RAISE; END IF; END;
 -- A fully cancelled/credited bill still blocks archive until money is actually recorded returned.
 INSERT INTO public.messes(id,org_id,name) VALUES(refund_site,org,'TEST ONLY refund closeout');
 INSERT INTO public.subscription_plans(id,mess_id,name,price_monthly,price_per_meal,absence_credit,meals_included) VALUES(refund_plan,refund_site,'TEST ONLY fixed',3000,0,false,'["lunch"]');
 purchase:=public.create_fixed_member_contract(org,actor,req||jsonb_build_object('key',gen_random_uuid(),'messId',refund_site,'planId',refund_plan));
 PERFORM public.record_member_collection(org,actor,(purchase->>'invoiceId')::UUID,gen_random_uuid(),300000,'cash',NULL);
 PERFORM public.cancel_fixed_member_contract(org,actor,jsonb_build_object('key',gen_random_uuid(),'contractId',purchase->>'contractId','effectiveOn',(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE,'reason','TEST ONLY cancelled service'));
 PERFORM public.issue_member_credit_note(org,actor,jsonb_build_object('key',gen_random_uuid(),'invoiceId',purchase->>'invoiceId','amountPaise',300000,'reason','TEST ONLY approved full fee credit',
 'expected',jsonb_build_object('billedPaise',300000,'paidPaise',300000,'creditPaise',0)));
 PERFORM public.begin_location_closing(org,actor,refund_site,gen_random_uuid(),'TEST ONLY refund closure');
 ASSERT NOT (public.fixed_location_closeout(org,actor,refund_site)->>'canArchive')::BOOLEAN,'member liability waived';
 refund_input:=jsonb_build_object('key',gen_random_uuid(),'invoiceId',purchase->>'invoiceId','refundId',gen_random_uuid(),'action','request','amountPaise',300000,'reason','TEST ONLY approved refund',
 'expectedVersion',NULL,'expected',NULL,'method',NULL,'reference',NULL,'evidence',NULL,'occurredAt',NULL,'recipientConfirmed',false,'exceptionReason',NULL);
 PERFORM public.transition_member_refund(org,actor,refund_input,NULL);
 verified:=clock_timestamp()-interval '1 second';assurance:=jsonb_build_object('actorId',actor,'verifiedAt',verified,'expiresAt',verified+interval '900 seconds');
 refund_input:=refund_input||jsonb_build_object('key',gen_random_uuid(),'action','approve','expectedVersion',1,'expected',jsonb_build_object('billedPaise',300000,'paidPaise',300000,'creditPaise',300000,'returnedPaise',0,'reservedPaise',0));
 PERFORM public.transition_member_refund(org,actor,refund_input,assurance);
 ASSERT NOT (public.fixed_location_closeout(org,actor,refund_site)->>'canArchive')::BOOLEAN,'approved refund treated returned';
 refund_input:=refund_input||jsonb_build_object('key',gen_random_uuid(),'action','dispatch','expectedVersion',2,'expected',NULL,'method','cash','evidence','TEST ONLY cash prepared');
 PERFORM public.transition_member_refund(org,actor,refund_input,assurance);
 ASSERT NOT (public.fixed_location_closeout(org,actor,refund_site)->>'canArchive')::BOOLEAN,'dispatched refund treated returned';
 refund_input:=refund_input||jsonb_build_object('key',gen_random_uuid(),'action','return','expectedVersion',3,'evidence','TEST ONLY recipient signed cash receipt','occurredAt',clock_timestamp(),'recipientConfirmed',true,'exceptionReason','TEST ONLY cash refund confirmed');
 PERFORM public.transition_member_refund(org,actor,refund_input,assurance);
 ASSERT (public.fixed_location_closeout(org,actor,refund_site)->>'canArchive')::BOOLEAN,'returned refund still blocks archive';
 PERFORM public.archive_fixed_location(org,actor,refund_site,gen_random_uuid(),'TEST ONLY obligations resolved');
 ASSERT (SELECT count(*) FROM public.payments WHERE invoice_id=(purchase->>'invoiceId')::UUID)=1,'refund erased original collection';
 -- Inbox completion and subscription activation share one transaction.
 UPDATE public.product_subscriptions SET provider_subscription_id='sub_TESTpilot' WHERE org_id=org AND product_id='mess';
 payload:=jsonb_build_object('event','subscription.charged','created_at',extract(epoch FROM clock_timestamp())::BIGINT,
 'payload',jsonb_build_object('subscription',jsonb_build_object('entity',jsonb_build_object('id','sub_TESTpilot'))))::TEXT;
 inbox:=public.receive_payment_webhook('TEST-charge',payload,repeat('c',64));
 PERFORM public.claim_payment_webhooks();SELECT lease_token INTO lease FROM public.payment_events_inbox WHERE id=inbox;
 PERFORM public.complete_payment_webhook(inbox,lease,jsonb_build_object('paymentId','pay_TESTpilot','status','active','periodEnd',clock_timestamp()+interval '30 days','amount',49900));
 ASSERT (SELECT status='active' FROM public.product_subscriptions WHERE org_id=org AND product_id='mess'),'charge did not activate';
 ASSERT (SELECT count(*) FROM public.product_payment_events WHERE provider_event_id='TEST-charge')=1,'charge duplicated';
 ASSERT (SELECT status='processed' FROM public.payment_events_inbox WHERE id=inbox),'activation not acknowledged';
 inbox:=public.receive_payment_webhook('TEST-rollback',replace(payload,'sub_TESTpilot','sub_MISSING'),repeat('d',64));
 PERFORM public.claim_payment_webhooks();SELECT lease_token INTO lease FROM public.payment_events_inbox WHERE id=inbox;
 BEGIN PERFORM public.complete_payment_webhook(inbox,lease,jsonb_build_object('paymentId','pay_MISSING','status','active','periodEnd',clock_timestamp()+interval '30 days','amount',49900)); RAISE EXCEPTION 'TEST missing subscription';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'UNKNOWN_SUBSCRIPTION' THEN RAISE; END IF; END;
 ASSERT (SELECT status='received' FROM public.payment_events_inbox WHERE id=inbox),'failed application acknowledged';
 BEGIN PERFORM public.complete_payment_webhook(inbox,NULL,NULL); RAISE EXCEPTION 'TEST null lease';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'WEBHOOK_LEASE_LOST' THEN RAISE; END IF; END;
 -- An older paid charge must extend access without regressing newer cancellation state.
 UPDATE public.product_subscriptions SET status='cancelled',last_event_at=clock_timestamp() WHERE org_id=org AND product_id='mess';
 PERFORM public.apply_product_payment_event('sub_TESTpilot','TEST-late-charge','pay_TESTlate','subscription.charged','active',clock_timestamp()+interval '60 days',49900,clock_timestamp()-interval '1 hour');
 ASSERT (SELECT status='cancelled' AND current_period_end>clock_timestamp()+interval '59 days' FROM public.product_subscriptions WHERE org_id=org AND product_id='mess'),'late charge lost paid entitlement or regressed state';
 -- Retry fencing, bounded backoff and dead-letter exclusion.
 PERFORM public.fail_payment_webhook(inbox,gen_random_uuid());
 ASSERT (SELECT status='received' FROM public.payment_events_inbox WHERE id=inbox),'stale lease changed retry';
 PERFORM public.fail_payment_webhook(inbox,lease);
 ASSERT (SELECT status='failed' AND next_attempt_at>clock_timestamp()+interval '40 seconds' AND next_attempt_at<=clock_timestamp()+interval '60 seconds' FROM public.payment_events_inbox WHERE id=inbox),'first retry backoff invalid';
 UPDATE public.payment_events_inbox SET attempts=9,next_attempt_at=clock_timestamp() WHERE id=inbox;
 PERFORM public.claim_payment_webhooks();SELECT lease_token INTO lease FROM public.payment_events_inbox WHERE id=inbox;
 PERFORM public.fail_payment_webhook(inbox,lease);
 ASSERT (SELECT status='dead_letter' AND lease_token IS NULL FROM public.payment_events_inbox WHERE id=inbox),'tenth attempt did not dead letter';
 UPDATE public.payment_events_inbox SET next_attempt_at=clock_timestamp() WHERE id=inbox;
 ASSERT NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.claim_payment_webhooks()) e WHERE e->>'id'=inbox::TEXT),'dead letter reclaimed';
 -- Abandoned claims recover after the lease; fresh claims stay fenced.
 UPDATE public.product_subscriptions SET provider_subscription_id=NULL WHERE org_id=org AND product_id='mess';
 PERFORM public.claim_product_checkout(org,'mess','starter',gen_random_uuid());
 BEGIN PERFORM public.claim_product_checkout(org,'mess','starter',gen_random_uuid());RAISE EXCEPTION 'TEST fresh checkout stolen';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CHECKOUT_RECONCILIATION_REQUIRED' THEN RAISE; END IF; END;
 UPDATE public.product_subscriptions SET checkout_claimed_at=clock_timestamp()-interval '16 minutes' WHERE org_id=org AND product_id='mess';
 PERFORM public.claim_product_checkout(org,'mess','starter',gen_random_uuid());
 -- Opposite date-line zones exercise local-day rules at every UTC test time.
 UPDATE public.product_subscriptions SET status='active',current_period_end=clock_timestamp()+interval '90 days' WHERE org_id=org AND product_id='mess';
 FOREACH zone IN ARRAY ARRAY['Etc/GMT+12','Pacific/Kiritimati'] LOOP
  UPDATE public.messes SET timezone=zone WHERE id=site;
  local_day:=(clock_timestamp() AT TIME ZONE zone)::DATE;
  req:=req||jsonb_build_object('key',gen_random_uuid(),'startsOn',local_day,'endsOn',local_day);
  purchase:=public.create_fixed_member_contract(org,actor,req);
  ASSERT (public.fixed_location_closeout(org,actor,site)->'counts'->>'active_members')::INTEGER>0,'location-local active contract ignored';
  PERFORM public.cancel_fixed_member_contract(org,actor,jsonb_build_object('key',gen_random_uuid(),'contractId',purchase->>'contractId','effectiveOn',local_day,'reason','TEST ONLY local day cancellation'));
  PERFORM public.issue_member_credit_note(org,actor,jsonb_build_object('key',gen_random_uuid(),'invoiceId',purchase->>'invoiceId','amountPaise',300000,'reason','TEST ONLY local day credit',
   'expected',jsonb_build_object('billedPaise',300000,'paidPaise',0,'creditPaise',0)));
  refund_input:=refund_input||jsonb_build_object('key',gen_random_uuid(),'invoiceId',purchase->>'invoiceId','refundId',gen_random_uuid(),'action','request','expectedVersion',NULL,'expected',NULL,'method',NULL,'reference',NULL,'evidence',NULL,'occurredAt',NULL,'recipientConfirmed',false,'exceptionReason',NULL);
  PERFORM public.transition_member_refund(org,actor,refund_input,NULL);
  req:=req||jsonb_build_object('key',gen_random_uuid(),'startsOn',local_day+1,'endsOn',local_day+2);
  purchase:=public.create_fixed_member_contract(org,actor,req);
  PERFORM public.cancel_fixed_member_contract(org,actor,jsonb_build_object('key',gen_random_uuid(),'contractId',purchase->>'contractId','effectiveOn',local_day+1,'reason','TEST ONLY future local cancellation'));
  BEGIN
   PERFORM public.issue_member_credit_note(org,actor,jsonb_build_object('key',gen_random_uuid(),'invoiceId',purchase->>'invoiceId','amountPaise',300000,'reason','TEST ONLY premature credit',
    'expected',jsonb_build_object('billedPaise',300000,'paidPaise',0,'creditPaise',0)));
   RAISE EXCEPTION 'TEST future cancellation credited';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'EFFECTIVE_CANCELLATION_REQUIRED' THEN RAISE; END IF; END;
  refund_input:=refund_input||jsonb_build_object('key',gen_random_uuid(),'invoiceId',purchase->>'invoiceId','refundId',gen_random_uuid());
  BEGIN PERFORM public.transition_member_refund(org,actor,refund_input,NULL);RAISE EXCEPTION 'TEST future cancellation refunded';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'REFUND_CANCELLED_CONTRACT_REQUIRED' THEN RAISE; END IF; END;
 END LOOP;
 ASSERT NOT has_table_privilege('authenticated','public.member_meal_redemptions','INSERT'),'browser redemption bypass';
END; $$;
ROLLBACK;
