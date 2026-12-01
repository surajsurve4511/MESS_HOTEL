/** Progressive confirmed-owner registration without business writes. Codex, 2026-10-08. */
import { z } from 'zod';

export const registrationSchema = z.object({
    name: z.string().trim().min(1).max(100), email: z.string().trim().email().max(254),
    product: z.enum(['mess', 'restaurant', 'room_service']),
    password: z.string().min(12).max(128), confirmation: z.string().min(12).max(128),
}).strict().refine(value => value.password === value.confirmation, 'Passwords must match');
export type RegistrationInput = z.infer<typeof registrationSchema>;
export interface RegistrationAuthClient {
    signOut(): Promise<{ error: unknown }>;
    signUp(input: { email: string; password: string; options: { emailRedirectTo: string; data: { name: string; product: RegistrationInput['product'] } } }): Promise<{ error: unknown }>;
}

/** Whitelist initial product; public query parameters never select price, plan or role. */
export function initialSignupProduct(search: string): RegistrationInput['product'] {
    const value = new URLSearchParams(search).get('product');
    return value === 'restaurant' || value === 'room_service' ? value : 'mess';
}

/** Create only an Auth identity; confirmed owner completes business setup separately. */
export async function registerOwner(auth: RegistrationAuthClient, input: RegistrationInput, origin: string, clearWorkspace: () => void): Promise<void> {
    const parsed = registrationSchema.safeParse(input);
    if (!parsed.success) throw new Error('Check your name, email and matching passwords of 12–128 characters.');
    const signedOut = await auth.signOut();
    if (signedOut.error) throw new Error('Could not close the previous session. Please retry.');
    clearWorkspace();
    const { name, email, password, product } = parsed.data;
    const { error } = await auth.signUp({ email, password, options: { emailRedirectTo: new URL('/login', origin).href, data: { name, product } } });
    if (error) throw new Error('Could not create your account. Check your details, retry later, or sign in if you already registered.');
}
