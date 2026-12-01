/** Real raw-parser/handler regressions with synthetic storage. Codex, 2026-10-10. */
import { Readable } from 'node:stream';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const storage = vi.hoisted(() => ({ from: vi.fn(), upload: vi.fn(), getPublicUrl: vi.fn() }));
vi.mock('../platform/data/supabase.js', () => ({ default: { storage } }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { warn: vi.fn() } }));
let router;
const org = '10000000-0000-4000-8000-000000000001';
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);
beforeEach(async () => {
    vi.stubEnv('VERCEL', '');
    vi.resetModules();
    router = (await import('../operations/menu/upload.routes.js')).default;
    vi.clearAllMocks();
    storage.from.mockReturnValue(storage);
    storage.upload.mockImplementation(async path => ({ data: { path }, error: null }));
    storage.getPublicUrl.mockImplementation(path => ({ data: { publicUrl: `https://storage.example.invalid/${path}` } }));
});
afterEach(() => vi.unstubAllEnvs());

/** Execute the real router middleware chain without opening a listening socket. */
function upload(body = png, mime = 'image/png', path = '/', orgId = org) {
    return new Promise((resolve, reject) => {
        const req = Readable.from(path === '/' ? [body] : []);
        req.headers = { 'content-type': mime, 'content-length': String(body.length ?? 0) };
        req.get = name => req.headers[name];
        req.user = { org_id: orgId };
        if (path !== '/') req.body = body;
        const res = { statusCode: 200, status(code) { this.statusCode = code; return this; },
            json(value) { resolve({ status: this.statusCode, body: value }); return this; } };
        const chain = router.stack.find(layer => layer.route?.path === path).route.stack;
        const next = index => error => {
            if (error) return router.stack.find(layer => !layer.route && layer.handle.length === 4).handle(error, req, res, reject);
            try { Promise.resolve(chain[index].handle(req, res, next(index + 1))).catch(reject); } catch (failure) { reject(failure); }
        };
        next(0)();
    });
}

it('raw PNG bytes pass the real parser and persist under server-owned business and UUID names', async () => {
    const result = await upload();
    expect(result.status).toBe(200);
    expect(storage.from).toHaveBeenCalledWith('dish-images');
    const [path, bytes, options] = storage.upload.mock.calls[0];
    expect(path).toMatch(new RegExp(`^${org}/[0-9a-f-]{36}\\.png$`));
    expect(bytes).toEqual(png);
    expect(options).toEqual({ contentType: 'image/png', upsert: false });
    expect(result.body.imageUrl).toContain(path);
});
it.each([
    ['image/jpeg', Buffer.from([255, 216, 255, 0])],
    ['image/gif', Buffer.from('GIF89a-example')],
    ['image/webp', Buffer.from('RIFF0000WEBPexample')],
])('accepts supported %s signatures', async (mime, bytes) => expect((await upload(bytes, mime)).status).toBe(200));
it.each(['image/svg+xml', 'text/html', 'multipart/form-data'])('rejects unsupported %s before storage', async mime => {
    expect((await upload(png, mime)).status).toBe(415);
    expect(storage.upload).not.toHaveBeenCalled();
});
it('rejects mismatched image bytes', async () => {
    expect((await upload(Buffer.from('<html>'), 'image/png')).status).toBe(400);
    expect(storage.upload).not.toHaveBeenCalled();
});
it('rejects empty image data', async () => expect((await upload(Buffer.alloc(0))).status).toBe(400));
it('raw parser rejects oversized data before storage', async () => {
    expect((await upload(Buffer.alloc(5 * 1024 * 1024 + 1))).status).toBe(413);
    expect(storage.upload).not.toHaveBeenCalled();
});
it.each([['', 5], ['1', 4]])('host VERCEL=%s accepts an image exactly %i MiB', async (host, mebibytes) => {
    vi.stubEnv('VERCEL', host);
    vi.resetModules();
    router = (await import('../operations/menu/upload.routes.js')).default;
    const bytes = Buffer.alloc(mebibytes * 1024 * 1024);
    png.copy(bytes);
    expect((await upload(bytes)).status).toBe(200);
    expect(storage.upload).toHaveBeenCalledOnce();
    expect(storage.upload.mock.calls[0][1].length).toBe(bytes.length);
});
it('Vercel rejects 4 MiB plus one byte before storage with the correct limit', async () => {
    vi.stubEnv('VERCEL', '1');
    vi.resetModules();
    router = (await import('../operations/menu/upload.routes.js')).default;
    const result = await upload(Buffer.alloc(4 * 1024 * 1024 + 1));
    expect(result).toEqual({ status: 413, body: { error: 'Image must be 4 MiB or smaller.' } });
    expect(storage.from).not.toHaveBeenCalled();
});
it('missing business authority cannot choose a storage path', async () => {
    expect((await upload(png, 'image/png', '/', '')).status).toBe(403);
    expect(storage.upload).not.toHaveBeenCalled();
});
it('legacy base64 upload ignores client filename and business path', async () => {
    const result = await upload({ base64: png.toString('base64'), mimeType: 'image/png', filename: '../other/private.html', org_id: 'other' }, 'application/json', '/url');
    expect(result.status).toBe(200);
    expect(result.body.filename).toMatch(new RegExp(`^${org}/`));
    expect(result.body.filename).not.toContain('other');
});
it.each(['not valid!', 'abc', '', 42, null, 'ab==', 'a==='])('rejects invalid base64 %s', async base64 => {
    expect((await upload({ base64 }, 'application/json', '/url')).status).toBe(400);
    expect(storage.upload).not.toHaveBeenCalled();
});
it.each(['error', 'throw', 'malformed', 'url'])('storage %s never returns a successful receipt', async failure => {
    if (failure === 'error') storage.upload.mockResolvedValue({ error: { message: 'private provider diagnostic' } });
    if (failure === 'throw') storage.upload.mockRejectedValue(Error('private provider diagnostic'));
    if (failure === 'malformed') storage.upload.mockResolvedValue({ data: { path: 'another-business/image.png' } });
    if (failure === 'url') storage.getPublicUrl.mockReturnValue({ data: {} });
    const result = await upload();
    expect(result.status).toBe(503);
    expect(result.body).not.toHaveProperty('imageUrl');
    expect(JSON.stringify(result.body)).not.toContain('private provider diagnostic');
});
