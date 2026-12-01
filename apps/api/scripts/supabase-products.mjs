/** Guarded Supabase preflight and additive product migrations. Codex, 2026-10-01. */
import dotenv from 'dotenv';
import { runRestaurantRollout } from './restaurantIntegrityRollout.mjs';
import { inspectBillingOrderHooks, runBillingOrderRollout } from './billingOrderRollout.mjs';
import { runBillingOrderInstallation } from './billingOrderInstallation.mjs';
import { verifyRestaurantInventory } from './restaurantInventoryVerification.mjs';
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

dotenv.config({ path:fileURLToPath(new URL('../.env',import.meta.url)),quiet:true });
const args=process.argv.slice(2);
const requestedProject=args.find(value=>value.startsWith('--project='))?.slice('--project='.length);
const configured=new URL(process.env.SUPABASE_URL || 'https://unconfigured.invalid');
const project=configured.hostname.split('.')[0];
if (!process.env.DATABASE_URL || !requestedProject || requestedProject!==project) {
    throw new Error('Supply --project=<configured Supabase project reference>; DATABASE_URL must be set privately in .env.');
}
const database=new URL(process.env.DATABASE_URL);
if (!['postgres:','postgresql:'].includes(database.protocol) || !database.hostname.endsWith('.supabase.com')
    || !(database.hostname.includes(project) || decodeURIComponent(database.username).includes(project))) {
    throw new Error('Database and API project references do not match. Refusing to connect.');
}
const password=decodeURIComponent(database.password);
const suppliedCertificate=fileURLToPath(new URL('../../../prod-ca-2021.crt',import.meta.url));
const environment={ ...process.env,PGHOST:database.hostname,PGPORT:database.port || '5432',
    PGDATABASE:database.pathname.slice(1),PGUSER:decodeURIComponent(database.username),PGPASSWORD:password,
    PGSSLMODE:'verify-full',PGSSLROOTCERT:process.env.SUPABASE_DB_CA_PATH || database.searchParams.get('sslrootcert')
        || (existsSync(suppliedCertificate) ? suppliedCertificate:'/etc/ssl/certs/ca-certificates.crt'),PGCONNECT_TIMEOUT:'10',
    PGOPTIONS:'-c statement_timeout=30000 -c lock_timeout=5000' };
/** Never pass credentials in command arguments or return an unsanitized connection error. */
function run(argumentsList,input) {
    const result=spawnSync('psql',['-X','--no-password','--set=ON_ERROR_STOP=1',...argumentsList],{
        env:environment,input,encoding:'utf8',timeout:60000,
    });
    if (result.status!==0) {
        const diagnostic=(result.stderr || result.error?.message || 'Database command failed')
            .replaceAll(process.env.DATABASE_URL,'[private connection]').replaceAll(password,'[private credential]');
        throw new Error(diagnostic);
    }
    return result.stdout;
}
if (args.includes('--verify-restaurant-inventory')) {
    runBillingOrderInstallation('verify', run);
    console.log(JSON.stringify(verifyRestaurantInventory(run)));
} else if (args.includes('--rehearse-restaurant-inventory') || args.includes('--install-restaurant-inventory')) {
    const source = readFileSync(new URL('../../../database/migrations/034_restaurant_inventory.sql', import.meta.url), 'utf8');
    const fingerprint = createHash('sha256').update(source).digest('hex');
    const installing = args.includes('--install-restaurant-inventory');
    if (installing && (!args.includes('--keep-existing-data') || !args.includes(`--sha256=${fingerprint}`))) {
        throw Error('Inventory installation requires --keep-existing-data and the exact --sha256 fingerprint.');
    }
    // Existing functions, immutable SQL/catalogue protections and provider hooks must still match 033.
    runBillingOrderInstallation('verify', run);
    const transaction = installing ? source : source.replace(/^COMMIT;\s*$/m, 'ROLLBACK;');
    console.log(run([], transaction));
    console.log(JSON.stringify({ inventoryInstalled: installing, rehearsalRolledBack: !installing, sha256: fingerprint }));
} else if (args.includes('--rehearse-numbered-billing-order-atomicity')) {
    console.log(JSON.stringify(runBillingOrderInstallation('rehearse',run)));
} else if (args.includes('--install-billing-order-atomicity')) {
    if (!args.includes('--keep-existing-data')) throw new Error('Installation requires --keep-existing-data.');
    const expectedSha256=args.find(value=>value.startsWith('--sha256='))?.slice('--sha256='.length);
    console.log(JSON.stringify(runBillingOrderInstallation('install',run,expectedSha256)));
} else if (args.includes('--verify-billing-order-atomicity')) {
    console.log(JSON.stringify(runBillingOrderInstallation('verify',run)));
} else if (args.includes('--inspect-billing-order-hooks')) {
    console.log(JSON.stringify(inspectBillingOrderHooks(run)));
} else if (args.includes('--preflight-billing-order-atomicity')) {
    console.log(JSON.stringify(runBillingOrderRollout('preflight',run)));
} else if (args.includes('--rehearse-billing-order-atomicity')) {
    console.log(JSON.stringify(runBillingOrderRollout('rehearse',run)));
} else if (args.includes('--rehearse-numbered-restaurant-integrity')) {
    console.log(JSON.stringify(runRestaurantRollout('rehearse',run)));
} else if (args.includes('--install-restaurant-integrity') && args.includes('--keep-existing-data')) {
    console.log(JSON.stringify(runRestaurantRollout('install',run)));
} else if (args.includes('--verify-restaurant-integrity')) {
    console.log(JSON.stringify(runRestaurantRollout('verify',run)));
    const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
    if(!secret)throw new Error('Service configuration required for zero-row schema verification.');
    for(const [table,columns] of [ ['restaurant_orders','id,guest_request'],['restaurant_order_items','id'],
        ['kitchen_order_tickets','id'],['table_sessions','id,closure_reason'],['order_status_log','id'] ]) {
        const url=new URL(`/rest/v1/${table}`,configured);
        url.searchParams.set('select',columns);url.searchParams.set('limit','0');
        const response=await fetch(url,{headers:{apikey:secret,Authorization:`Bearer ${secret}`},signal:AbortSignal.timeout(10000)});
        if(!response.ok)throw new Error(`Zero-row restaurant schema verification failed: ${table} (${response.status}).`);
        const rows=await response.json();
        if(!Array.isArray(rows)||rows.length!==0)throw new Error('Expected zero-row schema verification result.');
    }
    console.log('PASS: five service REST reads and both new columns resolve; zero customer records returned.');
} else if (args.includes('--rehearse-restaurant-integrity')) {
    const sources=['guest_order_access','legacy_restaurant_rpc_access','restaurant_core_server_access','restaurant_business_integrity'];
    const statements=sources.map(name=>readFileSync(new URL(`../../../database/proposals/${name}.sql`,import.meta.url),'utf8')
        .replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,''));
    console.log(run([],`BEGIN;\n${statements.join('\n')}\nROLLBACK;`));
    console.log('PASS: combined restaurant SQL rehearsed and rolled back. No business functions invoked, sequences advanced, or records rewritten.');
} else if (args.includes('--preflight-restaurant-integrity')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'migration_registry|'||COALESCE(to_regclass('supabase_migrations.schema_migrations')::TEXT,'absent');
      SELECT 'registered_migration|'||version||'|'||COALESCE(name,'') FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 10;
      SELECT 'rejection_031|'||EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.business_access_events') AND conname='business_access_events_action_check' AND strpos(pg_get_constraintdef(oid),'reject')>0);
      SELECT 'column|'||table_name||'|'||column_name||'|'||data_type FROM information_schema.columns
       WHERE table_schema='public' AND table_name IN ('restaurant_orders','restaurant_order_items','kitchen_order_tickets','restaurant_tables','table_sessions','dish_variants','modifier_groups','modifier_options','dish_modifier_groups') ORDER BY table_name,ordinal_position;
      SELECT 'function|'||p.oid::regprocedure||'|anon='||has_function_privilege('anon',p.oid,'EXECUTE')||'|authenticated='||has_function_privilege('authenticated',p.oid,'EXECUTE')
       FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
       AND p.proname IN ('create_qr_order','nextval_text','reset_daily_sequences','restaurant_price_items','restaurant_add_items','restaurant_update_kot','create_session_qr_order');
      SELECT 'constraint|'||conrelid::regclass||'|'||conname||'|'||pg_get_constraintdef(oid) FROM pg_constraint
       WHERE conrelid IN (to_regclass('public.restaurant_orders'),to_regclass('public.kitchen_order_tickets'),to_regclass('public.table_sessions')) AND contype='c';
      SELECT 'publication|'||pubname||'|'||tablename FROM pg_publication_tables WHERE schemaname='public'
       AND tablename IN ('restaurant_orders','restaurant_order_items','kitchen_order_tickets','table_sessions','order_status_log');
      COMMIT;`));
} else if (args.includes('--preflight-admin-rejection')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'audit_installed|'||(to_regclass('public.business_access_events') IS NOT NULL);
      SELECT 'access_rpc_installed|'||(to_regprocedure('public.transition_business_access(uuid,uuid,text,jsonb)') IS NOT NULL);
      SELECT conname,pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid IN ('public.organizations'::regclass,'public.business_access_events'::regclass)
       AND contype='c' ORDER BY conname; COMMIT;`));
} else if (args.includes('--validate-admin-rejection')) {
    const sources=['../../../database/migrations/031_reviewed_business_rejection.sql','../src/tests/adminAccess.rollback.sql','../src/tests/adminRejection.rollback.sql'];
    const statements=sources.map(path=>readFileSync(new URL(path,import.meta.url),'utf8')
        .replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,''));
    console.log(run([],`BEGIN;\n${statements.join('\n')}\nROLLBACK;`));
    console.log('Reviewed rejection migration and synthetic checks rolled back; no installed or retained business changes.');
} else if (args.includes('--upgrade-admin-rejection') && args.includes('--keep-existing-data')) {
    const installed=run(['--tuples-only','--no-align'],"SELECT (to_regprocedure('public.transition_business_access(uuid,uuid,text,jsonb)') IS NOT NULL)::int||'|'||(to_regprocedure('public.admin_business_directory(uuid,text,text,integer,integer)') IS NOT NULL)::int||'|'||(SELECT count(*) FROM pg_constraint WHERE conrelid='public.business_access_events'::regclass AND conname='business_access_events_action_check' AND strpos(pg_get_constraintdef(oid),'reject')>0);").trim();
    if(installed!=='1|1|0')throw new Error('Requires installed 030 and no existing rejection upgrade. Refusing overwrite.');
    console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/031_reviewed_business_rejection.sql',import.meta.url))]));
    console.log('Reviewed rejection installed; no existing approvals, audit receipts or financial records changed.');
} else if (args.includes('--verify-admin-rejection')) {
    for(const path of ['../src/tests/adminAccess.rollback.sql','../src/tests/adminRejection.rollback.sql']) {
        console.log(run(['--file',fileURLToPath(new URL(path,import.meta.url))]));
    }
    console.log('PASS: installed rejection/legacy review and original admin guarantees; synthetic fixtures rolled back.');
} else if (args.includes('--preflight-admin-access')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'setup_installed|'||(to_regprocedure('public.complete_owner_workspace_setup(uuid,jsonb)') IS NOT NULL);
      SELECT 'audit_installed|'||(to_regclass('public.business_access_events') IS NOT NULL);
      SELECT 'access_rpc_installed|'||(to_regprocedure('public.transition_business_access(uuid,uuid,text,jsonb)') IS NOT NULL);
      SELECT 'directory_rpc_installed|'||(to_regprocedure('public.admin_business_directory(uuid,text,text,integer,integer)') IS NOT NULL);
      SELECT table_name,column_name,data_type,character_maximum_length FROM information_schema.columns
       WHERE table_schema='public' AND (table_name='organizations' OR table_name='product_subscriptions') ORDER BY table_name,ordinal_position;
      SELECT conname,pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='public.organizations'::regclass; COMMIT;`));
} else if (args.includes('--validate-admin-access')) {
    const sources=['../../../database/migrations/030_audited_business_access.sql','../src/tests/adminAccess.rollback.sql'];
    const statements=sources.map(path=>readFileSync(new URL(path,import.meta.url),'utf8')
        .replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,''));
    console.log(run([],`BEGIN;\n${statements.join('\n')}\nROLLBACK;`));
    console.log('Admin access migration and synthetic checks rolled back. No installed change or payment/Auth provider calls.');
} else if (args.includes('--upgrade-admin-access') && args.includes('--keep-existing-data')) {
    const installed=run(['--tuples-only','--no-align'],"SELECT (to_regprocedure('public.complete_owner_workspace_setup(uuid,jsonb)') IS NOT NULL)::int||'|'||(to_regclass('public.business_access_events') IS NOT NULL)::int||'|'||(to_regprocedure('public.transition_business_access(uuid,uuid,text,jsonb)') IS NOT NULL)::int||'|'||(to_regprocedure('public.admin_business_directory(uuid,text,text,integer,integer)') IS NOT NULL)::int;").trim();
    if(installed!=='1|0|0|0')throw new Error('Requires installed setup and no existing/partial admin objects. Refusing overwrite.');
    console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/030_audited_business_access.sql',import.meta.url))]));
    console.log('Audited access and directory installed. No existing approval, role or financial records changed.');
} else if (args.includes('--verify-admin-access')) {
    console.log(run(['--file',fileURLToPath(new URL('../src/tests/adminAccess.rollback.sql',import.meta.url))]));
    console.log('PASS: installed admin access, full directory counts, immutable audit and authority fixtures rolled back.');
} else if (args.includes('--preflight-business-setup')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'bootstrap_installed|'||(to_regprocedure('public.bootstrap_owner_workspace(uuid)') IS NOT NULL);
      SELECT 'setup_settings_installed|'||(to_regclass('public.organization_setup_settings') IS NOT NULL);
      SELECT 'setup_rpc_installed|'||(to_regprocedure('public.complete_owner_workspace_setup(uuid,jsonb)') IS NOT NULL);
      COMMIT;`));
} else if (args.includes('--validate-business-setup')) {
    const sources=['../../../database/migrations/029_resumable_business_setup.sql','../src/tests/businessSetup.rollback.sql'];
    const statements=sources.map(path=>readFileSync(new URL(path,import.meta.url),'utf8')
        .replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,''));
    console.log(run([],`BEGIN;\n${statements.join('\n')}\nROLLBACK;`));
    console.log('Business setup migration and synthetic checks rolled back. No installed change or external Auth calls.');
} else if (args.includes('--upgrade-business-setup') && args.includes('--keep-existing-data')) {
    const installed=run(['--tuples-only','--no-align'],"SELECT (to_regprocedure('public.bootstrap_owner_workspace(uuid)') IS NOT NULL)::int||'|'||(to_regclass('public.organization_setup_settings') IS NOT NULL)::int||'|'||(to_regprocedure('public.complete_owner_workspace_setup(uuid,jsonb)') IS NOT NULL)::int;").trim();
    if(installed!=='1|0|0')throw new Error('Requires installed bootstrap and no existing/partial setup objects. Refusing overwrite.');
    console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/029_resumable_business_setup.sql',import.meta.url))]));
    console.log('One-time setup migration installed. No existing identities, business terms or financial records changed.');
} else if (args.includes('--verify-business-setup')) {
    console.log(run(['--file',fileURLToPath(new URL('../src/tests/businessSetup.rollback.sql',import.meta.url))]));
    console.log('PASS: installed one-time setup, identity isolation and privilege fixtures rolled back.');
} else if (args.includes('--preflight-credit-notes')) {
    console.log(run([],`BEGIN READ ONLY;
      SELECT 'cancellations_installed|'||(to_regprocedure('public.cancel_fixed_member_contract(uuid,uuid,jsonb)') IS NOT NULL);
      SELECT 'credit_notes_table|'||(to_regclass('public.member_invoice_credit_notes') IS NOT NULL);
      SELECT 'credit_notes_rpc|'||(to_regprocedure('public.issue_member_credit_note(uuid,uuid,jsonb)') IS NOT NULL);
      SELECT conname,pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='public.invoices'::regclass; COMMIT;`));
} else if (args.includes('--validate-credit-notes')) {
    const sources=['../../../database/migrations/028_cancelled_contract_credit_notes.sql','../src/tests/collections.rollback.sql','../src/tests/fixedCancellations.rollback.sql','../src/tests/creditNotes.rollback.sql'];
    const statements=sources.map(path=>readFileSync(new URL(path,import.meta.url),'utf8')).join('\n')
        .replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,'');
    console.log(run([],`BEGIN;\n${statements}\nROLLBACK;`));
    console.log('Credit-note migration and synthetic checks rolled back. No installed change.');
} else if (args.includes('--upgrade-credit-notes') && args.includes('--keep-existing-data')) {
    const installed=run(['--tuples-only','--no-align'],"SELECT (to_regprocedure('public.cancel_fixed_member_contract(uuid,uuid,jsonb)') IS NOT NULL)::int||'|'||(to_regclass('public.member_invoice_credit_notes') IS NOT NULL)::int||'|'||(to_regprocedure('public.issue_member_credit_note(uuid,uuid,jsonb)') IS NOT NULL)::int||'|'||(to_regprocedure('public.member_invoice_amounts(uuid)') IS NOT NULL)::int;").trim();
    if(installed!=='1|0|0|0')throw new Error('Requires installed cancellations and no existing/partial credit-note objects. Refusing overwrite.');
    console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/028_cancelled_contract_credit_notes.sql',import.meta.url))]));
    console.log('Credit-note migration installed. No existing bills, receipts or terms rewritten; no credits issued.');
} else if (args.includes('--verify-credit-notes')) {
    console.log(run(['--file',fileURLToPath(new URL('../src/tests/creditNotes.rollback.sql',import.meta.url))]));
    const url=new URL('/rest/v1/invoices',configured);
    url.searchParams.set('select','id,payments(amount),member_invoice_credit_notes(id,amount_paise,reason,actor_id,created_at),member_fixed_contracts(id,member_contract_cancellations(effective_on))');url.searchParams.set('limit','0');
    const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!secret)throw new Error('Service configuration required for zero-row schema verification.');
    const response=await fetch(url,{headers:{apikey:secret,Authorization:`Bearer ${secret}`},signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error(`Zero-row credit-note relationship verification failed (${response.status}).`);
    const rows=await response.json();if(!Array.isArray(rows)||rows.length!==0)throw new Error('Expected zero-row verification result.');
    console.log('PASS: installed credit-note fixtures rolled back; invoice relationships resolve without returning customer records.');
} else if (args.includes('--preflight-cancellations')) {
    console.log(run([],`BEGIN READ ONLY;
      SELECT 'renewals_installed|'||(to_regprocedure('public.guard_fixed_contract_period()') IS NOT NULL);
      SELECT 'cancellations_table|'||(to_regclass('public.member_contract_cancellations') IS NOT NULL);
      SELECT 'cancellations_rpc|'||(to_regprocedure('public.cancel_fixed_member_contract(uuid,uuid,jsonb)') IS NOT NULL);
      SELECT tgname FROM pg_trigger WHERE tgrelid='public.subscriber_attendance'::regclass AND NOT tgisinternal; COMMIT;`));
} else if (args.includes('--validate-cancellations')) {
    const sources=['../../../database/migrations/027_fixed_contract_cancellations.sql','../src/tests/fixedRenewals.rollback.sql','../src/tests/fixedCancellations.rollback.sql'];
    const statements=sources.map(path=>readFileSync(new URL(path,import.meta.url),'utf8')).join('\n')
        .replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,'');
    console.log(run([],`BEGIN;\n${statements}\nROLLBACK;`));
    console.log('Cancellation migration and synthetic checks rolled back. No installed change.');
} else if (args.includes('--upgrade-cancellations') && args.includes('--keep-existing-data')) {
    const installed=run(['--tuples-only','--no-align'],"SELECT (to_regprocedure('public.guard_fixed_contract_period()') IS NOT NULL)::int||'|'||(to_regclass('public.member_contract_cancellations') IS NOT NULL)::int||'|'||(to_regprocedure('public.cancel_fixed_member_contract(uuid,uuid,jsonb)') IS NOT NULL)::int;").trim();
    if(installed!=='1|0|0')throw new Error('Requires installed renewals and no existing/partial cancellation objects. Refusing overwrite.');
    console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/027_fixed_contract_cancellations.sql',import.meta.url))]));
    console.log('Cancellation migration installed. No existing contracts cancelled or financial records rewritten.');
} else if (args.includes('--verify-cancellations')) {
    console.log(run(['--file',fileURLToPath(new URL('../src/tests/fixedCancellations.rollback.sql',import.meta.url))]));
    const {fixedContractSelection}=await import('../src/products/mess/fixedEntitlement.js');
    const url=new URL('/rest/v1/subscribers',configured);url.searchParams.set('select',`id,${fixedContractSelection}`);url.searchParams.set('limit','0');
    const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
    if(!secret)throw new Error('Service configuration required for zero-row schema verification.');
    const response=await fetch(url,{headers:{apikey:secret,Authorization:`Bearer ${secret}`},signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error(`Zero-row cancellation relationship verification failed (${response.status}).`);
    const rows=await response.json();if(!Array.isArray(rows)||rows.length!==0)throw new Error('Expected zero-row verification result.');
    console.log('PASS: installed cancellation fixtures rolled back and REST history resolves without returning customer records.');
} else if (args.includes('--preflight-renewals')) {
    console.log(run([],`BEGIN READ ONLY;
      SELECT conname,pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='public.member_fixed_contracts'::regclass;
      SELECT 'renewals_installed|'||(to_regprocedure('public.guard_fixed_contract_period()') IS NOT NULL); COMMIT;`));
} else if (args.includes('--validate-renewals')) {
    const sources=['../../../database/migrations/026_fixed_contract_renewals.sql','../src/tests/fixedContracts.rollback.sql','../src/tests/fixedRenewals.rollback.sql'];
    const statements=sources.map(path=>readFileSync(new URL(path,import.meta.url),'utf8')).join('\n')
        .replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,'');
    console.log(run([],`BEGIN;\n${statements}\nROLLBACK;`));
    console.log('Renewal migration and synthetic checks rolled back without retained records.');
} else if (args.includes('--upgrade-renewals') && args.includes('--keep-existing-data')) {
    const installed=run(['--tuples-only','--no-align'],"SELECT (to_regprocedure('public.guard_fixed_contract_period()') IS NOT NULL)::int||'|'||EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.member_fixed_contracts'::regclass AND conname='member_fixed_contracts_subscriber_id_key')::int;").trim();
    if(installed!=='0|1')throw new Error('Renewals already or partly installed. Refusing reapply/overwrite.');
    console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/026_fixed_contract_renewals.sql',import.meta.url))]));
    console.log('Renewal migration installed. No member, contract, bill or receipt was rewritten.');
} else if (args.includes('--verify-renewals')) {
    console.log(run(['--file',fileURLToPath(new URL('../src/tests/fixedRenewals.rollback.sql',import.meta.url))]));
    const {fixedContractSelection}=await import('../src/products/mess/fixedEntitlement.js');
    for(const [table,select] of [['subscribers',`id,${fixedContractSelection}`],['invoices','id,member_fixed_contracts(plan_name,starts_on,ends_on)']]) {
        const url=new URL(`/rest/v1/${table}`,configured);url.searchParams.set('select',select);url.searchParams.set('limit','0');
        const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
        if(!secret)throw new Error('Service configuration required for zero-row schema verification.');
        const response=await fetch(url,{headers:{apikey:secret,Authorization:`Bearer ${secret}`},signal:AbortSignal.timeout(10000)});
        if(!response.ok)throw new Error(`Zero-row ${table} relationship verification failed (${response.status}).`);
        const rows=await response.json();if(!Array.isArray(rows)||rows.length!==0)throw new Error('Expected zero-row verification result.');
        console.log(`PASS: ${table} REST relationships resolve without returning customer records.`);
    }
    console.log('Installed renewals verified with synthetic rollback checks.');
} else if (args.includes('--validate-contracts')) {
    const migration=readFileSync(new URL('../../../database/migrations/025_fixed_member_contracts.sql',import.meta.url),'utf8');
    const checks=readFileSync(new URL('../src/tests/fixedContracts.rollback.sql',import.meta.url),'utf8');
    console.log(run([],`BEGIN;\n${(migration+'\n'+checks).replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,'')}\nROLLBACK;`));
    console.log('Contract migration and synthetic fixtures rolled back. No installed changes.');
} else if (args.includes('--upgrade-contracts') && args.includes('--keep-existing-data')) {
    const installed=run(['--tuples-only','--no-align'],"SELECT to_regclass('public.member_fixed_contracts') IS NOT NULL OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='subscribers' AND column_name='billing_mode');").trim();
    if(installed!=='f')throw new Error('Contract objects already or partly installed. Refusing overwrite.');
    console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/025_fixed_member_contracts.sql',import.meta.url))]));
    console.log('Fixed contracts installed. Existing memberships marked legacy; no prices, receipts or entitlements converted.');
} else if (args.includes('--verify-contracts')) {
    console.log(run(['--file',fileURLToPath(new URL('../src/tests/fixedContracts.rollback.sql',import.meta.url))]));
    console.log('Installed contracts passed synthetic rollback verification.');
} else if (args.includes('--preflight-contracts')) {
    console.log(run([], `BEGIN READ ONLY;
      SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns
      WHERE table_schema='public' AND table_name IN ('profiles','subscribers','subscription_plans','invoices','subscriber_attendance') ORDER BY table_name,ordinal_position;
      SELECT conrelid::regclass,conname,pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid IN ('public.subscribers'::regclass,'public.subscription_plans'::regclass,'public.invoices'::regclass,'public.profiles'::regclass);
      SELECT 'contracts_installed|'||(to_regclass('public.member_fixed_contracts') IS NOT NULL); COMMIT;`));
} else if (args.includes('--validate-collections')) {
    const migration=readFileSync(new URL('../../../database/migrations/024_member_collections.sql',import.meta.url),'utf8');
    const checks=readFileSync(new URL('../src/tests/collections.rollback.sql',import.meta.url),'utf8');
    console.log(run([],`BEGIN;\n${(migration+'\n'+checks).replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,'')}\nROLLBACK;`));
    console.log('Collection migration and synthetic checks rolled back; no installed change.');
} else if (args.includes('--upgrade-collections') && args.includes('--keep-existing-data')) {
    const installed=run(['--tuples-only','--no-align'],"SELECT to_regclass('public.member_collection_requests') IS NOT NULL OR to_regprocedure('public.record_member_collection(uuid,uuid,uuid,uuid,bigint,text,text)') IS NOT NULL;").trim();
    if(installed!=='f')throw new Error('Collection objects already exist; refusing to reapply or overwrite.');
    console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/024_member_collections.sql',import.meta.url))]));
    console.log('Collection migration applied without data reset.');
} else if (args.includes('--verify-collections')) {
    console.log(run([],`SELECT 'rpc_service|'||has_function_privilege('service_role','public.record_member_collection(uuid,uuid,uuid,uuid,bigint,text,text)','EXECUTE');
      SELECT 'rpc_browser|'||has_function_privilege('authenticated','public.record_member_collection(uuid,uuid,uuid,uuid,bigint,text,text)','EXECUTE');
      SELECT 'direct_api_insert|'||has_table_privilege('service_role','public.payments','INSERT');
      SELECT 'direct_browser_insert|'||has_table_privilege('authenticated','public.payments','INSERT');
      SELECT 'receipt_rls|'||relrowsecurity FROM pg_class WHERE oid='public.member_collection_requests'::regclass;`));
    console.log(run(['--file',fileURLToPath(new URL('../src/tests/collections.rollback.sql',import.meta.url))]));
} else if (args.includes('--preflight-collections')) {
    console.log(run([], `SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns
      WHERE table_schema='public' AND table_name IN ('payments','invoices','user_mess_roles','roles','profiles','product_subscriptions') ORDER BY table_name,ordinal_position;
      SELECT conrelid::regclass,conname,pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid IN ('public.payments'::regclass,'public.invoices'::regclass);
      SELECT 'collections_installed|'||(to_regprocedure('public.record_member_collection(uuid,uuid,uuid,uuid,bigint,text,text)') IS NOT NULL);`));
} else if (args.includes('--test-lifecycle-rollback')) {
    console.log(run(['--file',fileURLToPath(new URL('../src/tests/locationClosing.rollback.sql',import.meta.url))]));
    console.log('Installed closing RPC/guards passed synthetic rollback checks. No existing data changed.');
} else if (args.includes('--validate-lifecycle')) {
    const statements=['../../../database/migrations/023_location_closing.sql','../src/tests/locationClosing.rollback.sql']
        .map(path=>readFileSync(new URL(path,import.meta.url),'utf8').replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,''));
    console.log(run([],`BEGIN;\n${statements.join('\n')}\nROLLBACK;`));
    console.log('Closing migration and synthetic fixtures rolled back. No emails sent or existing records changed.');
} else if (args.includes('--upgrade-lifecycle') && args.includes('--keep-existing-data')) {
    const installed=run(['--tuples-only','--no-align'],"SELECT (to_regprocedure('public.begin_location_closing(uuid,uuid,uuid,uuid,text)') IS NOT NULL)::int||'|'||EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='messes' AND column_name='lifecycle_state')::int;").trim();
    if (installed!=='0|0') throw new Error('Lifecycle already or partly installed. Use verification; never reapply or reset.');
    console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/023_location_closing.sql',import.meta.url))]));
    console.log('Closing guards installed. No location was closed/archived and no account/financial history was deleted.');
} else if (args.includes('--verify-lifecycle')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'lifecycle_events_rls|'||relrowsecurity FROM pg_class WHERE oid=to_regclass('public.location_lifecycle_events');
      SELECT 'closing_rpc|anon='||has_function_privilege('anon','public.begin_location_closing(uuid,uuid,uuid,uuid,text)','EXECUTE')
       ||'|authenticated='||has_function_privilege('authenticated','public.begin_location_closing(uuid,uuid,uuid,uuid,text)','EXECUTE')
       ||'|service='||has_function_privilege('service_role','public.begin_location_closing(uuid,uuid,uuid,uuid,text)','EXECUTE');
      SELECT 'commitment_guard|'||c.relname FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE t.tgname='location_commitment_guard' AND NOT t.tgisinternal ORDER BY c.relname;
      SELECT 'receipt_insert|service='||has_table_privilege('service_role','public.location_lifecycle_events','INSERT');
      SELECT 'state|'||lifecycle_state||'|'||count(*) FROM public.messes GROUP BY lifecycle_state;
      COMMIT;`));
} else if (args.includes('--preflight-lifecycle')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'column|'||table_name||'|'||column_name||'|'||data_type FROM information_schema.columns
        WHERE table_schema='public' AND table_name IN ('messes','subscribers','subscription_plans','pos_orders','pos_order_items',
        'restaurant_orders','restaurant_order_items','table_sessions','hotel_rooms','hotel_stays','service_orders','service_order_items',
        'table_reservations','dispatch_orders','invoices','payments') ORDER BY table_name,ordinal_position;
      SELECT 'lifecycle_installed|'||(to_regprocedure('public.begin_location_closing(uuid,uuid,uuid,uuid,text)') IS NOT NULL);
      SELECT 'required_column|'||table_name||'|'||column_name||'|'||COALESCE(column_default,'none') FROM information_schema.columns
       WHERE table_schema='public' AND table_name IN ('subscribers','pos_order_items','dishes','hotel_stays','service_orders') AND is_nullable='NO';
      COMMIT;`));
} else if (args.includes('--preflight-foundation')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'bootstrap_installed|'||(to_regprocedure('public.bootstrap_owner_workspace(uuid)') IS NOT NULL);
      SELECT 'column|'||table_schema||'.'||table_name||'|'||column_name||'|'||data_type||'|nullable='||is_nullable
        FROM information_schema.columns WHERE (table_schema='public' AND table_name IN ('organizations','profiles','roles','user_mess_roles'))
        OR (table_schema='auth' AND table_name='users' AND column_name IN ('id','email','email_confirmed_at','banned_until','deleted_at','raw_user_meta_data'))
        ORDER BY table_schema,table_name,ordinal_position;
      SELECT 'orphan_organizations|'||count(*) FROM public.organizations o WHERE owner_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.org_id=o.id);
      SELECT 'auth_trigger|'||t.tgname||'|'||p.proname FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
        WHERE t.tgrelid='auth.users'::regclass AND NOT t.tgisinternal;
      SELECT 'closure_column|'||table_name||'|'||column_name||'|'||data_type FROM information_schema.columns WHERE table_schema='public'
        AND table_name IN ('subscribers','invoices','payments','pos_orders','tabs','table_sessions','hotel_stays','hotel_rooms','service_orders','restaurant_orders','restaurant_order_items','table_reservations','dispatch_orders','mess_inventory')
        AND column_name IN ('id','mess_id','org_id','status','amount_due','amount','balance_credits','total_amount','payment_status','current_stock','is_closed','room_id','start_date','end_date','expires_at') ORDER BY table_name,ordinal_position;
      COMMIT;`));
} else if (args.includes('--validate-foundation')) {
    const statements=['../../../database/migrations/021_owner_workspace_bootstrap.sql','../../../database/migrations/022_location_closure_checklist.sql','../src/tests/foundation.rollback.sql']
        .map(path=>readFileSync(new URL(path,import.meta.url),'utf8').replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,''));
    console.log(run([],`BEGIN;\n${statements.join('\n')}\nROLLBACK;`));
    console.log('Foundation migration and randomly identified synthetic fixtures rolled back. No emails sent or existing records modified.');
} else if (args.includes('--upgrade-foundation') && args.includes('--keep-existing-data')) {
    const flags=run(['--tuples-only','--no-align'],"SELECT (to_regprocedure('public.bootstrap_owner_workspace(uuid)') IS NOT NULL)::int||'|'||(to_regprocedure('public.location_closure_checklist(uuid,uuid,uuid)') IS NOT NULL)::int;").trim();
    if (flags!=='0|0') throw new Error('Foundation functions already or partly installed; use verification instead of reapplying.');
    const statements=['../../../database/migrations/021_owner_workspace_bootstrap.sql','../../../database/migrations/022_location_closure_checklist.sql']
        .map(path=>readFileSync(new URL(path,import.meta.url),'utf8').replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,''));
    console.log(run([],`BEGIN;\n${statements.join('\n')}\nCOMMIT;`));
    console.log('Additive foundation migrations committed together. No account/location/financial records deleted.');
} else if (args.includes('--verify-foundation')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'bootstrap_receipt_rls|'||relrowsecurity FROM pg_class WHERE oid=to_regclass('public.owner_workspace_bootstraps');
      SELECT 'rpc|'||p.proname||'|anon='||has_function_privilege('anon',p.oid,'EXECUTE')||'|authenticated='||has_function_privilege('authenticated',p.oid,'EXECUTE')||'|service_role='||has_function_privilege('service_role',p.oid,'EXECUTE')
        FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('bootstrap_owner_workspace','location_closure_checklist');
      SELECT 'orphan_organizations|'||count(*) FROM public.organizations o WHERE owner_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.org_id=o.id);
      SELECT 'direct_delete|'||table_name||'|authenticated='||has_table_privilege('authenticated','public.'||table_name,'DELETE')||'|anon='||has_table_privilege('anon','public.'||table_name,'DELETE')
        FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('organizations','profiles','messes');
      COMMIT;`));
} else if (args.includes('--preflight-admin')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'platform_admins|'||count(*) FROM public.profiles WHERE is_super_admin;
      SELECT 'admin_table_rls|'||relname||'|'||relrowsecurity FROM pg_class
        WHERE relnamespace='public'::regnamespace AND relname IN ('profiles','organizations');
      SELECT 'policy|'||tablename||'|'||cmd||'|'||COALESCE(qual,'')||'|'||COALESCE(with_check,'')
        FROM pg_policies WHERE schemaname='public' AND tablename IN ('profiles','organizations');
      SELECT 'sensitive_update|'||table_name||'|'||column_name||'|'||has_column_privilege('authenticated',
        format('public.%I',table_name),column_name,'UPDATE') FROM information_schema.columns
        WHERE table_schema='public' AND ((table_name='profiles' AND column_name IN ('is_super_admin','org_id'))
          OR (table_name='organizations' AND column_name IN ('approval_status','owner_id')));
      COMMIT;`));
} else if (args.includes('--reset-preflight')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'reset_table|'||tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename;
      SELECT 'auth_users|'||count(*) FROM auth.users;
      SELECT 'storage_objects|'||count(*) FROM storage.objects;
      SELECT 'organizations|'||count(*) FROM public.organizations;
      SELECT 'profiles|'||count(*) FROM public.profiles;
      COMMIT;`));
} else if (args.includes('--reset-test-data') && args.includes('--confirm-delete-all-test-users-and-data')) {
    console.log(run([],`BEGIN;
      DO $$ DECLARE targets text; BEGIN
        IF EXISTS(SELECT 1 FROM storage.objects) THEN
          RAISE EXCEPTION 'Storage objects exist. Review and remove these separately using the Storage API before resetting.';
        END IF;
        SELECT string_agg(format('%I.%I',schemaname,tablename),', ' ORDER BY tablename) INTO targets
          FROM pg_tables WHERE schemaname='public'
          AND tablename NOT IN ('schema_migrations','spatial_ref_sys')
          AND NOT EXISTS(SELECT 1 FROM pg_depend d JOIN pg_extension e ON e.oid=d.refobjid
            WHERE d.classid='pg_class'::regclass AND d.objid=format('%I.%I',schemaname,tablename)::regclass AND d.deptype='e');
        IF targets IS NOT NULL THEN EXECUTE 'TRUNCATE TABLE '||targets||' RESTART IDENTITY'; END IF;
      END $$;
      DELETE FROM auth.users;
      SELECT 'remaining_auth_users|'||count(*) FROM auth.users;
      SELECT 'remaining_organizations|'||count(*) FROM public.organizations;
      SELECT 'remaining_profiles|'||count(*) FROM public.profiles;
      COMMIT;`));
    console.log('Authorized test-data reset committed. Schema and migrations retained; no default account created.');
} else if (args.includes('--validate-invitations')) {
    const files=['../../../database/migrations/020_staff_invitations.sql','../src/tests/invitations.rollback.sql'];
    const statements=files.map(path=>readFileSync(new URL(path,import.meta.url),'utf8')
        .replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,''));
    console.log(run([],`BEGIN;\n${statements.join('\n')}\nROLLBACK;`));
    console.log('Invitation migration, auth identities and test fixtures rolled back. No emails sent.');
} else if (args.includes('--upgrade-invitations')) {
    console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/020_staff_invitations.sql',import.meta.url))]));
} else if (args.includes('--test-invitations-rollback')) {
    console.log(run(['--file',fileURLToPath(new URL('../src/tests/invitations.rollback.sql',import.meta.url))]));
} else if (args.includes('--preflight-invitations')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'auth_trigger|'||t.tgname||'|'||p.proname FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
        WHERE t.tgrelid='auth.users'::regclass AND NOT t.tgisinternal;
      SELECT 'auth_required_column|'||column_name||'|'||COALESCE(column_default,'none') FROM information_schema.columns
        WHERE table_schema='auth' AND table_name='users' AND is_nullable='NO';
      SELECT 'invitations_installed|'||(to_regclass('public.staff_invitations') IS NOT NULL);
      COMMIT;`));
} else if (args.includes('--validate-team')) {
    const statements=['../../../database/migrations/019_team_roles.sql','../src/tests/team.rollback.sql'].map(path=>readFileSync(new URL(path,import.meta.url),'utf8')
        .replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,''));
    console.log(run([],`BEGIN;\n${statements.join('\n')}\nROLLBACK;`));
    console.log('Team migration and test fixtures rolled back.');
} else if (args.includes('--upgrade-team')) {
    console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/019_team_roles.sql',import.meta.url))]));
} else if (args.includes('--test-team-rollback')) {
    console.log(run(['--file',fileURLToPath(new URL('../src/tests/team.rollback.sql',import.meta.url))]));
} else if (args.includes('--validate-menu-revision')) {
    const migration=readFileSync(new URL('../../../database/migrations/018_service_menu_revision.sql',import.meta.url),'utf8');
    const tests=readFileSync(new URL('../src/tests/supabase-products.rollback.sql',import.meta.url),'utf8');
    const statements=(migration+'\n'+tests).replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,'');
    console.log(run([],`BEGIN;\n${statements}\nROLLBACK;`));
    console.log('Revision migration and test fixtures rolled back.');
} else if (args.includes('--upgrade-menu-revision')) {
    console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/018_service_menu_revision.sql',import.meta.url))]));
    console.log('Menu edit revision protection installed; existing serving allocations preserved.');
} else if (args.includes('--verify')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'organizations|'||count(*) FROM organizations;
      SELECT 'profiles|'||count(*) FROM profiles;
      SELECT 'locations|'||count(*) FROM messes;
      SELECT 'menu_revision_installed|'||EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='service_menu_items' AND column_name='revision');
      SELECT 'team_migration_installed|'||(to_regclass('public.team_role_events') IS NOT NULL);
      SELECT 'retained_test_organizations|'||count(*) FROM organizations WHERE id IN
        ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
      SELECT 'new_table|'||relname||'|rls='||relrowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace
        AND relname IN ('product_subscriptions','product_payment_events','hotel_rooms','hotel_stays','service_menu_items',
          'service_orders','service_order_items','service_order_events','stay_folio_payments','team_role_events','staff_invitations') ORDER BY relname;
      SELECT 'privileged_rpc|'||p.proname||'|anon='||has_function_privilege('anon',p.oid,'EXECUTE')
        ||'|authenticated='||has_function_privilege('authenticated',p.oid,'EXECUTE')||'|service_role='||has_function_privilege('service_role',p.oid,'EXECUTE')
        FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND (p.proname LIKE 'stayserve_%'
          OR p.proname IN ('start_product_trial','claim_product_checkout','apply_product_payment_event','assign_team_role',
            'create_staff_invitation','accept_staff_invitation','revoke_staff_invitation')) ORDER BY p.proname;
      COMMIT;`));
} else if (args.includes('--validate')) {
    const statements=['../../../database/migrations/016_subscription_products.sql','../../../database/migrations/017_room_service.sql','../../../database/migrations/018_service_menu_revision.sql',
        '../src/tests/supabase-products.rollback.sql'].map(path=>readFileSync(new URL(path,import.meta.url),'utf8')
        .replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').replace(/^ROLLBACK;\s*$/gm,''));
    console.log(run([],`BEGIN;\n${statements.join('\n')}\nROLLBACK;`));
    console.log('Migration validation and test-only fixtures rolled back. No schema or test data retained.');
} else if (args.includes('--test-rollback')) {
    console.log(run(['--file',fileURLToPath(new URL('../src/tests/supabase-products.rollback.sql',import.meta.url))]));
    console.log('Test-only fixtures rolled back.');
} else if (args.includes('--preflight')) {
    console.log(run(['--tuples-only','--no-align'],`BEGIN READ ONLY;
      SELECT 'table|'||table_name FROM information_schema.tables WHERE table_schema='public'
        AND table_name IN ('organizations','profiles','messes','saas_subscriptions','product_subscriptions','hotel_rooms','hotel_stays','service_orders');
      SELECT 'column|'||table_name||'|'||column_name||'|'||data_type||'|nullable='||is_nullable||'|default='||COALESCE(column_default,'none')
        FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('organizations','messes','profiles','saas_subscriptions') ORDER BY table_name,ordinal_position;
      COMMIT;`));
} else if (args.includes('--apply') && args.includes('--keep-existing-data')) {
    const flags=run(['--tuples-only','--no-align'],"SELECT (to_regclass('public.product_subscriptions') IS NOT NULL)::int||'|'||(to_regclass('public.hotel_rooms') IS NOT NULL)::int;").trim();
    if (flags==='0|0') {
        console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/016_subscription_products.sql',import.meta.url))]));
        console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/017_room_service.sql',import.meta.url))]));
    } else if (flags==='1|0') {
        console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/017_room_service.sql',import.meta.url))]));
    } else if (flags==='1|1') console.log('Product migrations appear present; not reapplying. Run --preflight and verify migration history.');
    else throw new Error('Unexpected partial product schema. Manual review is required.');
    const upgrades=run(['--tuples-only','--no-align'],"SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='service_menu_items' AND column_name='revision')::int||'|'||(to_regclass('public.team_role_events') IS NOT NULL)::int;").trim().split('|');
    if(upgrades[0]==='0') console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/018_service_menu_revision.sql',import.meta.url))]));
    if(upgrades[1]==='0') console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/019_team_roles.sql',import.meta.url))]));
    const invitationsInstalled=run(['--tuples-only','--no-align'],"SELECT (to_regclass('public.staff_invitations') IS NOT NULL)::int;").trim();
    if(invitationsInstalled==='0') console.log(run(['--file',fileURLToPath(new URL('../../../database/migrations/020_staff_invitations.sql',import.meta.url))]));
    console.log('Existing accounts and operational data were not reset or deleted.');
} else throw new Error('Use --preflight, or --apply --keep-existing-data after reviewing the migrations and taking a database backup.');
