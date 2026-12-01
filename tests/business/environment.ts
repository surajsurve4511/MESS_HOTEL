import { readFileSync } from 'node:fs';
import { config } from 'dotenv';
const environmentFile = process.env.E2E_ENV_FILE || '.env.browser.local';
config({ path: environmentFile, quiet: true } as Parameters<typeof config>[0]);

export function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} in ${environmentFile}. See docs/testing/BROWSER_WORKFLOWS.md.`);
  return value;
}
export function workspaceURL() {
  const baseURL = required('E2E_BASE_URL');
  const url = new URL(baseURL);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('E2E_BASE_URL must be a bare http(s) workspace origin without credentials.');
  }
  return url.origin;
}
export function environment() {
  const baseURL = workspaceURL();
  let discovered: { baseURL?: string; businessId?: string; businessName?: string; locations?: { id: string }[] } = {};
  try { discovered = JSON.parse(readFileSync('.playwright/business-context.json', 'utf8')); } catch { /* First login has not completed. */ }
  if (discovered.baseURL !== baseURL) discovered = {};
  const businessId = process.env.E2E_BUSINESS_ID?.trim() || discovered.businessId || required('E2E_BUSINESS_ID');
  const businessName = process.env.E2E_BUSINESS_NAME?.trim() || discovered.businessName || required('E2E_BUSINESS_NAME');
  const locationId = process.env.E2E_LOCATION_ID?.trim() || (discovered.locations?.length === 1 ? discovered.locations[0].id : required('E2E_LOCATION_ID'));
  return { baseURL, businessId, businessName, locationId };
}
export const authFile = '.playwright/business-owner.json';
