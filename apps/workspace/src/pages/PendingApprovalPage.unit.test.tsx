/** Honest customer eligibility states, rendered in Node memory only. Codex, 2026-10-08. */
import { beforeEach, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
const fixture=vi.hoisted(()=>({status:'pending'}));
vi.mock('@/stores/authStore',()=>({useAuthStore:()=>({organization:{id:'test-business',business_tag:'test-only-mess',approval_status:fixture.status},user:{id:'owner'},logout:vi.fn()})}));
vi.mock('@/lib/api',()=>({authApi:{me:vi.fn()},setToken:vi.fn()}));
vi.mock('@/lib/supabase',()=>({default:{auth:{signOut:vi.fn(),getSession:vi.fn(),getUser:vi.fn()}}}));
import PendingApprovalPage from './PendingApprovalPage';
const render=()=>renderToStaticMarkup(createElement(MemoryRouter,null,createElement(PendingApprovalPage)));
beforeEach(()=>{fixture.status='pending'});
it('pending applications offer status refresh and setup, not paid access or preview trials',()=>{
    const html=render();expect(html).toContain('Application received');expect(html).toContain('Refresh business status');
    expect(html).toContain('Set up business location');expect(html).not.toContain('Products &amp; billing');expect(html).not.toContain('14-day');
});
it.each([['suspended','Business access suspended'],['rejected','Business application not approved'],['unrecognized','Business status unavailable'],['pending_approval','Application awaiting review']])('status %s has truthful messaging and no operations/setup offer', (status,title)=>{
    fixture.status=status;const html=render();expect(html).toContain(title);expect(html).not.toContain('Set up business location');
    expect(html).not.toContain('Products &amp; billing');expect(html).toContain('Account settings');
});
it('active business can continue without representing approval as payment',()=>{
    fixture.status='active';const html=render();expect(html).toContain('Business approved');expect(html).toContain('Products &amp; billing');
    expect(html).toContain('does not start a trial or record payment');
});
