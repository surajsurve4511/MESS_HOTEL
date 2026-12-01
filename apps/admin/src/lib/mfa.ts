/** Platform adapter for shared actor-bound Supabase authenticator orchestration. */
import supabase from './supabase';
import { authenticatorClient } from '@hospitalityos/ui/authenticator';
export type { AuthenticatorSetup } from '@hospitalityos/ui/authenticator';
const client = authenticatorClient(supabase.auth, 'HospitalityOS platform');
export const existingAuthenticator = client.existing;
export const enrollAuthenticator = client.enroll;
export const verifyAuthenticator = client.verify;
