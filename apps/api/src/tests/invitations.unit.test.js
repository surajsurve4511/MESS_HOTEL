/** Confirmed identity, token secrecy and invitation activation tests. Codex, 2026-10-02. */
import {beforeEach,describe,it,expect,vi} from 'vitest';
const {db}=vi.hoisted(()=>({db:{auth:{getUser:vi.fn()},rpc:vi.fn()}}));
vi.mock('../platform/data/supabase.js',()=>({default:db}));
vi.mock('../platform/observability/logger.js',()=>({logger:{error:vi.fn(),warn:vi.fn()}}));
import router from '../platform/team/invitations.routes.js';
import {invitationHash,invitationToken,requireConfirmedIdentity} from '../platform/team/invitations.js';
const userId='20000000-0000-4000-8000-000000000003';
const token='a'.repeat(64);
const identity={id:userId,email:'test@example.invalid',email_confirmed_at:'2026-10-02T00:00:00Z'};
function context(authorization='Bearer unit-test-access-token',body={token}) {
    const req={body,get:name=>name==='authorization' ? authorization:undefined};
    const res={statusCode:200,status(code){this.statusCode=code;return this;},set(){return this;},json(body){this.body=body;return this;}};
    return {req,res,next:vi.fn()};
}
async function accept(body={token},header) {
    const {req,res}=context(header,body);
    const route=router.stack.find(layer=>layer.route?.path==='/accept').route;
    for(const layer of route.stack){let next=false;await layer.handle(req,res,()=>{next=true;});if(!next) break;}
    return res;
}
beforeEach(()=>{db.auth.getUser.mockReset().mockResolvedValue({data:{user:identity}});db.rpc.mockReset().mockResolvedValue({data:{accepted:true}});});
describe('invitation identity verification',()=>{
    it.each(['','Basic x','Bearer','Bearer x y'])('rejects malformed authorization %j',async header=>{
        const {req,res,next}=context(header);await requireConfirmedIdentity(req,res,next);
        expect(res.statusCode).toBe(401);expect(db.auth.getUser).not.toHaveBeenCalled();expect(next).not.toHaveBeenCalled();
    });
    it('rejects a forged or expired session',async()=>{
        db.auth.getUser.mockResolvedValue({error:{code:'invalid',status:401},data:{user:null}});
        expect((await accept()).statusCode).toBe(401);expect(db.rpc).not.toHaveBeenCalled();
    });
    it.each([{...identity,email_confirmed_at:null},{...identity,email:null}])('requires a confirmed email %j',async user=>{
        db.auth.getUser.mockResolvedValue({data:{user}});expect((await accept()).statusCode).toBe(403);expect(db.rpc).not.toHaveBeenCalled();
    });
    it('fails closed when auth verification is offline',async()=>{
        db.auth.getUser.mockRejectedValue(new Error('offline'));expect((await accept()).statusCode).toBe(503);expect(db.rpc).not.toHaveBeenCalled();
    });
});
describe('email-bound invitation activation contract',()=>{
    it('passes only the verified auth UUID and hashed link token to the transaction',async()=>{
        expect((await accept()).body).toEqual({accepted:true});
        expect(db.rpc).toHaveBeenCalledWith('accept_staff_invitation',{p_hash:invitationHash(token),p_auth_user:userId});
        expect(db.rpc.mock.calls[0][1].p_hash).not.toBe(token);
    });
    it.each(['','x'.repeat(64),'a'.repeat(63),'A'.repeat(64)])('rejects malformed tokens %j',async token=>{
        expect((await accept({token})).statusCode).toBe(400);expect(db.rpc).not.toHaveBeenCalled();
    });
    it('does not accept client account, role or identity overrides',async()=>{
        expect((await accept({token,authUserId:userId,orgId:userId})).statusCode).toBe(400);expect(db.rpc).not.toHaveBeenCalled();
    });
    it.each(['INVITED_EMAIL_REQUIRED','INVITATION_INVALID','ACCOUNT_ALREADY_ATTACHED','DIRECTORY_IDENTITY_CONFLICT'])('returns a safe conflict for %s',async message=>{
        db.rpc.mockResolvedValue({error:{message}});expect((await accept()).statusCode).toBe(409);
    });
    it('does not expose unknown database diagnostics',async()=>{
        db.rpc.mockResolvedValue({error:{message:'internal SQL information'}});const response=await accept();
        expect(response.statusCode).toBe(503);expect(response.body.error).not.toContain('internal');
    });
    it('generates unpredictable 32-byte tokens and stable non-plaintext hashes',()=>{
        const first=invitationToken(),second=invitationToken();expect(first).toMatch(/^[a-f0-9]{64}$/);expect(second).not.toBe(first);
        expect(invitationHash(first)).not.toBe(first);expect(invitationHash(first)).toBe(invitationHash(first));
    });
});
