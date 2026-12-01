/** Eligibility messages and server denials never confuse suspension/payment/approval. Codex, 2026-10-08. */
import { expect, it, vi } from 'vitest';
vi.mock('../platform/data/supabase.js', () => ({ default: {} }));
import { businessAccessView } from '@hospitalityos/contracts/business-access';
import { requireActiveOrg } from '../platform/security/security.js';
it.each([['pending','BUSINESS_PENDING_APPROVAL'],['pending_approval','BUSINESS_PENDING_APPROVAL'],
    ['suspended','BUSINESS_SUSPENDED'],['rejected','BUSINESS_REJECTED'],['unknown','BUSINESS_STATUS_UNAVAILABLE'],
    [undefined,'BUSINESS_STATUS_UNAVAILABLE'],['constructor','BUSINESS_STATUS_UNAVAILABLE'],['__proto__','BUSINESS_STATUS_UNAVAILABLE']])('status %j fails closed with accurate reason %s', (status,code)=>{
    const res={status:vi.fn().mockReturnThis(),json:vi.fn()},next=vi.fn();
    requireActiveOrg({user:{approval_status:status,is_super_admin:true}},res,next);
    expect(next).not.toHaveBeenCalled();expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json.mock.calls[0][0].code).toBe(code);expect(businessAccessView(status).operational).toBe(false);
});
it('approval grants business eligibility only and never claims a payment or trial',()=>{
    const next=vi.fn();requireActiveOrg({user:{approval_status:'active'}},{},next);expect(next).toHaveBeenCalledOnce();
    expect(businessAccessView('active').message).toContain('does not start a trial or record payment');
});
it('callers cannot mutate the shared access policy',()=>{
    const view=businessAccessView('rejected');view.operational=true;
    expect(businessAccessView('rejected').operational).toBe(false);
});
