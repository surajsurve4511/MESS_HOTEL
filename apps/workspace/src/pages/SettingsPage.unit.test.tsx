/** Account settings truthfulness and private billing visibility; Node only. Codex, 2026-10-08. */
import { beforeEach, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
const fixture=vi.hoisted(()=>({userId:'owner'}));
vi.mock('@/stores/authStore',()=>({useAuthStore:()=>({user:{id:fixture.userId,email:'owner@example.invalid'},profile:{name:'Test owner',phone:null},
    organization:{id:'test-business',owner_id:'owner',name:'Test business',business_tag:'test-mess',approval_status:'active'},setProfile:vi.fn(),logout:vi.fn()})}));
vi.mock('@/lib/api',()=>({authApi:{businessSetup:vi.fn(),updateProfile:vi.fn(),changePassword:vi.fn()}}));
vi.mock('@/lib/supabase',()=>({default:{auth:{signOut:vi.fn()}}}));
import SettingsPage from './SettingsPage';
function render(){return renderToStaticMarkup(createElement(MemoryRouter,null,createElement(SettingsPage)));}
beforeEach(()=>{fixture.userId='owner';});
it('offers working profile/password/team workflows without fake business save or role controls',()=>{
    const html=render();expect(html).toContain('Save profile');expect(html).toContain('Change password');expect(html).toContain('href="/team"');
    expect(html).not.toContain('Save Details');expect(html).not.toContain('Create Custom Role');expect(html).not.toContain('Low Inventory Alerts');
});
it('uses the server password minimum and maximum on the password form',()=>{
    const html=render();expect(html).toContain('minLength="12"');expect(html).toContain('maxLength="128"');expect(html).toContain('href="/forgot-password"');
});
it('staff never receive the owner billing setup/loading section',()=>{
    expect(render()).toContain('Loading billing setup');fixture.userId='staff';
    const html=render();expect(html).not.toContain('Loading billing setup');expect(html).not.toContain('Billing contact');expect(html).toContain('Test business');
});
