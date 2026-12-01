/** Project-bound storage operator command; no automatic startup provisioning. Codex, 2026-10-10. */
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { prepareDishImageStorage, validateStorageProject } from './dishImageStorage.mjs';

dotenv.config({ path: new URL('../.env', import.meta.url), quiet: true });
const args = process.argv.slice(2);
try {
    const project = args.find(value => value.startsWith('--project='))?.slice(10);
    const create = args.includes('--create-public-menu-bucket');
    if (args.length !== 2 || args.filter(value => value.startsWith('--project=')).length !== 1
        || (!create && !args.includes('--check'))) throw Error('Use --check OR --create-public-menu-bucket with --project=<project>.');
    validateStorageProject(project, process.env.SUPABASE_URL);
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw Error('Private service configuration is required.');
    const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
        { auth: { autoRefreshToken: false, persistSession: false } });
    console.log(JSON.stringify(await prepareDishImageStorage(client.storage, create)));
} catch {
    // Provider errors can contain URLs/headers; expose neither raw errors nor credentials.
    console.error('Storage setup could not be verified. Check project, service configuration, bucket policy and connectivity. Creation is never retried automatically.');
    process.exitCode = 1;
}
