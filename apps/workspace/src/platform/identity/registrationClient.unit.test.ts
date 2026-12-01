/** Signup validation and account separation without provider calls. Codex, 2026-10-08. */
import { beforeEach, expect, it, vi } from 'vitest';
import { initialSignupProduct, registerOwner, type RegistrationInput } from './registrationClient';
const input: RegistrationInput={name:'Test Owner',email:'owner@example.invalid',password:'synthetic-password-input',confirmation:'synthetic-password-input',product:'mess'};
const auth={signOut:vi.fn(),signUp:vi.fn()},clearWorkspace=vi.fn();
beforeEach(()=>{vi.clearAllMocks();auth.signOut.mockResolvedValue({error:null});auth.signUp.mockResolvedValue({error:null});});
it.each(['','?product=mess','?product=invalid&plan=pro&is_super_admin=true'])('invalid or missing product query defaults safely: %s',search=>{
    expect(initialSignupProduct(search)).toBe('mess');
});
it.each(['restaurant','room_service'])('preserves valid initial product %s',product=>{
    expect(initialSignupProduct('?product='+product)).toBe(product);
});
it('signup carries only identity details and initial product, never paid plan or role',async()=>{
    await registerOwner(auth,{...input,name:' Test Owner ',email:' owner@example.invalid '},'https://workspace.example.invalid',clearWorkspace);
    expect(clearWorkspace).toHaveBeenCalledOnce();
    expect(auth.signUp).toHaveBeenCalledWith({email:input.email,password:input.password,options:{emailRedirectTo:'https://workspace.example.invalid/login',data:{name:input.name,product:'mess'}}});
});
it.each([{...input,confirmation:'different-password-input'},{...input,password:'short',confirmation:'short'},
    {...input,email:'invalid'},{...input,name:' '},{...input,password:'x'.repeat(129),confirmation:'x'.repeat(129)}])('invalid signup never signs out or creates records %j',async value=>{
    await expect(registerOwner(auth,value,'https://workspace.example.invalid',clearWorkspace)).rejects.toThrow('Check your name');
    expect(auth.signOut).not.toHaveBeenCalled();expect(auth.signUp).not.toHaveBeenCalled();expect(clearWorkspace).not.toHaveBeenCalled();
});
it('failed previous-session signout prevents creating another identity',async()=>{
    auth.signOut.mockResolvedValueOnce({error:new Error('offline')});
    await expect(registerOwner(auth,input,'https://workspace.example.invalid',clearWorkspace)).rejects.toThrow('previous session');
    expect(auth.signUp).not.toHaveBeenCalled();expect(clearWorkspace).not.toHaveBeenCalled();
});
it('provider signup failure remains recoverable without exposing its diagnostics',async()=>{
    auth.signUp.mockResolvedValueOnce({error:new Error('private provider detail')});
    await expect(registerOwner(auth,input,'https://workspace.example.invalid',clearWorkspace)).rejects.toThrow('Could not create your account');
});
