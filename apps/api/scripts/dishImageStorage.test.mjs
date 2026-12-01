/** Storage setup refusal and retention checks with synthetic SDK results. Codex, 2026-10-10. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { dishImagePolicy, prepareDishImageStorage, validateStorageProject } from './dishImageStorage.mjs';
const bucket = { id: 'dish-images', public: true, file_size_limit: dishImagePolicy.fileSizeLimit,
    allowed_mime_types: [...dishImagePolicy.allowedMimeTypes] };
const missing = { error: { status: 400, statusCode: '404' } };
function fixture(responses, createResult = { error: null }) {
    const calls = [];
    return { calls, getBucket: async name => { calls.push(['get', name]); return responses.shift(); },
        createBucket: async (...args) => { calls.push(['create', ...args]); return createResult; } };
}
test('project binding rejects another project, non-HTTPS and malformed references', () => {
    const project = 'abcdefghijklmnopqrst';
    validateStorageProject(project, `https://${project}.supabase.co`);
    for (const [ref, url] of [[project, 'https://other.supabase.co'], [project, `http://${project}.supabase.co`],
        ['wrong', 'https://wrong.supabase.co'], [project, `https://${project}.supabase.co?key=secret`]])
        assert.throws(() => validateStorageProject(ref, url));
});
test('an existing compliant bucket is reused without writes even with create requested', async () => {
    const storage = fixture([{ data: bucket }]);
    assert.equal((await prepareDishImageStorage(storage, true)).status, 'verified');
    assert.deepEqual(storage.calls, [['get', 'dish-images']]);
});
test('read-only check refuses missing bucket without creating it', async () => {
    const storage = fixture([missing]);
    await assert.rejects(prepareDishImageStorage(storage), /MISSING/);
    assert.equal(storage.calls.length, 1);
});
for (const status of ['401', '403', '500', undefined]) test(`inventory failure ${status} cannot authorize public creation`, async () => {
    const storage = fixture([{ error: { statusCode: status } }]);
    await assert.rejects(prepareDishImageStorage(storage, true), /UNAVAILABLE/);
    assert.equal(storage.calls.length, 1);
});
test('creates only after confirmed absence and verifies persisted policy', async () => {
    const storage = fixture([missing, { data: bucket }]);
    assert.equal((await prepareDishImageStorage(storage, true)).status, 'created-and-verified');
    assert.deepEqual(storage.calls.map(call => call[0]), ['get', 'create', 'get']);
    assert.deepEqual(storage.calls[1], ['create', 'dish-images', dishImagePolicy]);
});
test('uncertain creation is not retried or reported as success', async () => {
    const storage = fixture([missing], { error: { statusCode: '500' } });
    await assert.rejects(prepareDishImageStorage(storage, true), /UNCONFIRMED/);
    assert.equal(storage.calls.length, 2);
});
test('post-create verification failure stays unconfirmed', async () => {
    await assert.rejects(prepareDishImageStorage(fixture([missing, { error: { statusCode: '500' } }]), true), /UNCONFIRMED/);
});
for (const changed of [{ public: false }, { file_size_limit: null }, { allowed_mime_types: ['image/*'] }, { id: 'other' }])
    test(`existing policy mismatch ${Object.keys(changed)[0]} refuses mutation`, async () => {
        const storage = fixture([{ data: { ...bucket, ...changed } }]);
        await assert.rejects(prepareDishImageStorage(storage, true), /REVIEW_REQUIRED/);
        assert.equal(storage.calls.length, 1);
    });
