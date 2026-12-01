/** Isolated AR asset validation tests; no services or credentials. Author: Codex, 2026-10-01. */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { arAssetFields, isValidArAssetUrl, MAX_AR_ASSET_URL_LENGTH } from '../lib/arAssets.js';

const metadataSchema = z.object(arAssetFields);

describe('dish AR metadata validation', () => {
    it.each([
        'https://cdn.example.com/dishes/paneer.glb',
        'https://cdn.example.com/dishes/PANEER.GLB?token=abc%3D&expires=123',
        '/models/paneer-tikka.glb',
        '/models/restaurant_1/paneer.v2.glb',
    ])('accepts an allowed GLB URL: %s', value => {
        expect(metadataSchema.parse({ ar_model_url: value }).ar_model_url).toBe(value);
    });

    it.each([
        'http://example.com/food.glb', 'javascript:alert(1)', 'data:model/gltf-binary;base64,AAA',
        'https://user:password@example.com/food.glb', 'https://user@example.com/food.glb',
        'https://@example.com/food.glb', 'https://:@example.com/food.glb', 'https:///example.com/food.glb',
        '//example.com/food.glb', '/images/food.glb', '/models/../food.glb',
        '/models/%2e%2e/food.glb', '/models/food.glb?next=elsewhere', '/models/food.glb#view',
        '/models//food.glb', '/models/food.glb/extra', '/models/.food.glb',
        '/models/food.usdz', 'https://example.com/food.gltf', 'https://example.com/food.glb#fragment',
        ' https://example.com/food.glb', 'https://example.com/foo\nbar.glb',
        'https://example.com/foo\u0000bar.glb', 'https://example.com/foo%0abar.glb',
        'https://example.com/foo\\bar.glb', 'https://example.com/food.glb ',
    ])('rejects unsafe or incorrect model URLs: %s', value => {
        expect(metadataSchema.safeParse({ ar_model_url: value }).success).toBe(false);
    });

    it('validates the iOS URL independently as USDZ', () => {
        expect(metadataSchema.parse({ ar_ios_model_url: '/models/paneer.usdz' }).ar_ios_model_url)
            .toBe('/models/paneer.usdz');
        expect(metadataSchema.safeParse({ ar_ios_model_url: '/models/paneer.glb' }).success).toBe(false);
    });

    it('preserves omission and supports explicit null and empty-string clearing', () => {
        expect(metadataSchema.parse({})).toEqual({});
        expect(metadataSchema.parse({ ar_model_url: '', ar_ios_model_url: null }))
            .toEqual({ ar_model_url: null, ar_ios_model_url: null });
    });

    it('accepts the length limit and rejects longer values', () => {
        const prefix = 'https://cdn.example.com/';
        const atLimit = `${prefix}${'a'.repeat(MAX_AR_ASSET_URL_LENGTH - prefix.length - 4)}.glb`;
        expect(metadataSchema.safeParse({ ar_model_url: atLimit }).success).toBe(true);
        expect(metadataSchema.safeParse({ ar_model_url: `${atLimit}?x` }).success).toBe(false);
    });

    it.each([23, {}, [], false])('rejects non-string assets: %j', value => {
        expect(metadataSchema.safeParse({ ar_model_url: value }).success).toBe(false);
        expect(isValidArAssetUrl(value, 'glb')).toBe(false);
    });
});
