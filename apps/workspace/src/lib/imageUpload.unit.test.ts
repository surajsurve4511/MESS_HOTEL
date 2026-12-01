/** Raw frontend image transport and failure checks. Codex, 2026-10-10. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
let uploadImage: typeof import('./imageUpload')['uploadImage'];
const fetchMock = vi.fn();
const token = vi.fn();
beforeEach(async () => {
    vi.stubEnv('VITE_HOST_VERCEL', '');
    vi.resetModules();
    uploadImage = (await import('./imageUpload')).uploadImage;
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('localStorage', { getItem: token });
    fetchMock.mockReset(); token.mockReturnValue('synthetic-bearer');
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ imageUrl: 'https://storage.example.invalid/image.png' }) });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const image = () => new File(['synthetic'], 'menu.png', { type: 'image/png' });
it('sends the image bytes and matching content type instead of rejected multipart data', async () => {
    const file = image();
    expect(await uploadImage(file)).toEqual({ imageUrl: 'https://storage.example.invalid/image.png' });
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/upload$/), {
        method: 'POST', headers: { Authorization: 'Bearer synthetic-bearer', 'Content-Type': 'image/png' }, body: file,
    });
});
it.each([new File([], 'empty.png', { type: 'image/png' }), new File(['html'], 'bad.html', { type: 'text/html' }),
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' })])('rejects unsupported or unbounded input before sending', async file => {
    await expect(uploadImage(file)).rejects.toThrow(); expect(fetchMock).not.toHaveBeenCalled();
});
it.each([['', 5], ['1', 4]])('host marker %s accepts an image exactly %i MiB', async (host, mebibytes) => {
    vi.stubEnv('VITE_HOST_VERCEL', host);
    vi.resetModules();
    const { uploadImage: upload, IMAGE_UPLOAD_LIMIT } = await import('./imageUpload');
    const file = new File([new Uint8Array(mebibytes * 1024 * 1024)], 'menu.png', { type: 'image/png' });
    expect(IMAGE_UPLOAD_LIMIT.label).toBe(`${mebibytes} MiB`);
    await expect(upload(file)).resolves.toEqual({ imageUrl: 'https://storage.example.invalid/image.png' });
    expect(fetchMock).toHaveBeenCalledOnce();
});
it('Vercel rejects 4 MiB plus one byte before sending and shows the hosted limit', async () => {
    vi.stubEnv('VITE_HOST_VERCEL', '1');
    vi.resetModules();
    const { uploadImage: upload } = await import('./imageUpload');
    const file = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'menu.png', { type: 'image/png' });
    await expect(upload(file)).rejects.toThrow('Choose a JPEG, PNG, WebP or GIF image up to 4 MiB.');
    expect(fetchMock).not.toHaveBeenCalled();
});
it('refuses to send without a current credential', async () => {
    token.mockReturnValue(null); await expect(uploadImage(image())).rejects.toThrow(/Sign in/);
    expect(fetchMock).not.toHaveBeenCalled();
});
it.each([null, {}, { imageUrl: 'http://storage.example.invalid/image' }, { imageUrl: 'not a URL' }])('rejects invalid success payload %s', async value => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => value });
    await expect(uploadImage(image())).rejects.toThrow();
});
it('does not expose provider diagnostics or claim success on failure', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'private diagnostic' }) });
    await expect(uploadImage(image())).rejects.toThrow('Image upload failed. Please retry.');
});
it('preserves rejection when the network fails', async () => {
    fetchMock.mockRejectedValue(Error('offline'));
    await expect(uploadImage(image())).rejects.toThrow('offline');
});
