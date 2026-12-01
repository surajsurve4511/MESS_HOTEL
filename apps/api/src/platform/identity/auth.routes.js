/** Supabase account context, profile and recovery routes. Codex, 2026-10-08. */
import { Router } from 'express';
import supabaseAdmin from '../data/supabase.js';
import { normalizeBusinessTag } from '../../lib/businessTag.js';
import { validate } from '../security/validate.js';
import { z } from 'zod';
import { accessibleLocations } from '../locations/locationAccess.js';
import { verifiedIdentity } from './verifiedIdentity.js';
import { verifyCurrentPassword } from './passwordVerification.js';
import { logger } from '../observability/logger.js';
import { businessSetupSchema } from '@hospitalityos/contracts/business-setup';
import { completeBusinessSetup, readBusinessSetup } from './businessSetup.js';

const router = Router();

/** Explicit retry of incomplete signup; never grants approval or paid product access. */
router.post('/business-setup', validate({ body: businessSetupSchema }), async (req, res) => {
    const identity = await verifiedIdentity(req, res);
    if (identity) await completeBusinessSetup(identity, req.body, res);
});


/**
 * Middleware: Verify Supabase JWT and attach user context to req.
 * Uses supabase.auth.getUser(token) — official pattern.
 */
export const authenticateToken = async (req, res, next) => {
    const identity = await verifiedIdentity(req, res);
    if (!identity) return;
    try {
        // Get profile from profiles table
        const { data: profile, error } = await supabaseAdmin
            .from('profiles')
            .select(`
                id,
                org_id,
                is_super_admin,
                organizations:org_id (
                    approval_status
                )
            `)
            .eq('id', identity.id)
            .maybeSingle();
        if (error) return res.status(503).json({ error: 'Account context could not be verified. Please retry.', code: 'WORKSPACE_UNAVAILABLE' });
        if (!profile) return res.status(409).json({ error: 'Complete business setup or accept your staff invitation.', code: 'BUSINESS_SETUP_REQUIRED' });
        if (profile.id !== identity.id) return res.status(503).json({ error: 'Account context could not be verified. Please retry.', code: 'WORKSPACE_UNAVAILABLE' });
        if (!profile.org_id || !profile.organizations) return res.status(409).json({ error: 'Your business membership needs operator review.', code: 'WORKSPACE_REPAIR_REQUIRED' });
        req.identity = identity;
        req.user = {
            id: profile.id,
            org_id: profile.org_id,
            is_super_admin: profile.is_super_admin === true,
            approval_status: profile.organizations?.approval_status || 'unknown'
        };
        next();
    } catch (err) {
        logger.warn({ event: 'ACCOUNT_CONTEXT_UNAVAILABLE' }, 'Account context unavailable');
        res.status(503).json({ error: 'Account context could not be verified. Please retry.', code: 'WORKSPACE_UNAVAILABLE' });
    }
};

router.get('/business-setup', authenticateToken, readBusinessSetup);

// GET /api/auth/check-business-tag?tag=hostel-mess-pune — public, pre-signup
router.get('/check-business-tag', async (req, res) => {
    try {
        const tag = normalizeBusinessTag(req.query.tag);
        if (!tag) {
            return res.status(400).json({
                available: false,
                error: 'Use 3–40 characters: lowercase letters, numbers, and hyphens only.',
            });
        }

        const { data: existing, error } = await supabaseAdmin
            .from('organizations')
            .select('id')
            .eq('business_tag', tag)
            .maybeSingle();

        if (error) return res.status(503).json({ error: 'Could not verify business ID. Please retry.', code: 'BUSINESS_TAG_UNAVAILABLE' });
        if (existing) {
            return res.json({
                available: false,
                tag,
                message: 'This business ID is already registered. Contact support if this is your property.',
            });
        }

        res.json({ available: true, tag });
    } catch (err) {
        logger.warn({ event: 'BUSINESS_TAG_CHECK_UNAVAILABLE' }, 'Business ID check unavailable');
        res.status(503).json({ error: 'Could not verify business ID. Please retry.', code: 'BUSINESS_TAG_UNAVAILABLE' });
    }
});

// GET /api/auth/me — fetch full profile context after login
router.get('/me', async (req, res) => {
    const authUser = await verifiedIdentity(req, res);
    if (!authUser) return;
    try {
        // Membership is bound to the verified UUID, never an email-string match.
        let { data: profile, error: profileReadError } = await supabaseAdmin
            .from('profiles')
            .select(`
                id, org_id, name, email, phone, avatar_url, language_pref, created_at, is_super_admin,
                organizations:org_id (
                    approval_status,
                    type
                )
            `)
            .eq('id', authUser.id)
            .maybeSingle();

        if (profileReadError) return res.status(503).json({ error: 'Account context could not be verified. Please retry.' });

        // New owners finish explicit setup; a context read creates no business records.
        if (!profile) {
            if (authUser.user_metadata?.staff_signup === true) {
                return res.status(403).json({error:'Accept the staff invitation before opening a workspace',code:'INVITATION_REQUIRED'});
            }

            return res.status(409).json({ error: 'Complete your business setup to open the workspace.', code: 'BUSINESS_SETUP_REQUIRED' });
        }

        // Fetch related data in parallel to significantly reduce latency
        const [
            { data: org, error: organizationError },
            { data: subscription, error: subscriptionError },
            { data: roles, error: rolesError },
            { data: messes, error: locationsError }
        ] = await Promise.all([
            supabaseAdmin
                .from('organizations')
                .select('id, name, owner_id, type, approval_status, business_tag, created_at')
                .eq('id', profile.org_id)
                .single(),
            supabaseAdmin
                .from('saas_subscriptions')
                // Login needs access fields only; legacy schemas may not have notes.
                .select('plan_name, status, current_period_end')
                .eq('org_id', profile.org_id)
                .maybeSingle(),
            supabaseAdmin
                .from('user_mess_roles')
                .select('*, roles(name, permissions)')
                .eq('user_id', profile.id),
            supabaseAdmin
                .from('messes')
                .select('*')
                .eq('org_id', profile.org_id)
                .eq('is_active', true)
                .order('name')
        ]);

        // Failed reads are not evidence of an empty or authorized business context.
        if (organizationError || subscriptionError || rolesError || locationsError || !org) {
            return res.status(503).json({ error: 'Business context could not be verified. Please retry.', code: 'WORKSPACE_UNAVAILABLE' });
        }

        res.set?.('Cache-Control', 'no-store');
        res.json({
            user: { id: profile.id, email: authUser.email, phone: profile.phone },
            profile: {
                id: profile.id, org_id: profile.org_id, name: profile.name,
                email: profile.email, phone: profile.phone, avatar_url: profile.avatar_url,
                language_pref: profile.language_pref, created_at: profile.created_at,
                is_super_admin: profile.is_super_admin === true,
            },
            organization: org,
            subscription: subscription || null,
            roles: (roles || []).map(r => ({
                ...r,
                role_name: r.roles?.name,
                permissions: r.roles?.permissions,
            })),
            messes: accessibleLocations(messes || [], org, profile.id, roles || []),
        });
    } catch (err) {
        logger.warn({ event: 'WORKSPACE_CONTEXT_UNAVAILABLE' }, 'Workspace context unavailable');
        res.status(503).json({ error: 'Business context could not be verified. Please retry.', code: 'WORKSPACE_UNAVAILABLE' });
    }
});

const profileUpdateSchema = {
    body: z.object({
        name: z.string().trim().min(1, 'Name is required').max(100),
        phone: z.string().trim().max(20).optional().nullable(),
    }).strict(),
};

// PUT /api/auth/profile
router.put('/profile', authenticateToken, validate(profileUpdateSchema), async (req, res) => {
    try {
        const { name, phone } = req.body;

        const { data: profile, error } = await supabaseAdmin
            .from('profiles')
            .update({ name: name.trim(), phone: phone || null })
            .eq('id', req.user.id)
            .select('id, org_id, name, email, phone, avatar_url, language_pref, created_at')
            .single();

        if (error || !profile) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Also update Supabase Auth user metadata
        await supabaseAdmin.auth.admin.updateUserById(req.user.id, {
            user_metadata: { name: name.trim(), phone: phone || null },
        });

        res.json({ message: 'Profile updated', profile });
    } catch (err) {
        logger.warn({ event: 'PROFILE_UPDATE_UNAVAILABLE' }, 'Profile update unavailable');
        res.status(500).json({ error: 'Failed to update profile' });
    }
});

const changePasswordSchema = {
    body: z.object({
        currentPassword: z.string().min(1, 'Current password is required').max(128),
        newPassword: z.string().min(12, 'New password must be at least 12 characters').max(128),
    }).strict(),
};

// PUT /api/auth/change-password
router.put('/change-password', authenticateToken, validate(changePasswordSchema), async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;

        const verification = await verifyCurrentPassword(req.identity, currentPassword);
        if (verification.unavailable) return res.status(503).json({ error: 'Password verification is unavailable. Please retry.' });
        if (!verification.verified) return res.status(401).json({ error: 'Current password is incorrect' });

        // Update password via admin API
        const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(req.user.id, {
            password: newPassword,
        });

        if (updateError) {
            logger.warn({ event: 'PASSWORD_UPDATE_UNAVAILABLE' }, 'Password update unavailable');
            return res.status(500).json({ error: 'Failed to change password' });
        }

        res.json({ message: 'Password changed successfully' });
    } catch (err) {
        logger.warn({ event: 'PASSWORD_CHANGE_UNAVAILABLE' }, 'Password change unavailable');
        res.status(503).json({ error: 'Password change is unavailable. Please retry.' });
    }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', async (req, res) => {
    try {
        const parsed = z.object({ email: z.string().email().max(254) }).strict().safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ error: 'A valid email is required' });
        }

        // Use admin client to send reset email
        const { error } = await supabaseAdmin.auth.resetPasswordForEmail(
            parsed.data.email, {
                redirectTo: `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password`,
            },
        );

        if (error) {
            logger.warn({ event: 'PASSWORD_RECOVERY_REQUEST_UNAVAILABLE' }, 'Password recovery request unavailable');
        }

        // Always return success to prevent email enumeration
        res.json({ message: 'If that email is registered, a password reset link has been sent.' });
    } catch (err) {
        logger.warn({ event: 'PASSWORD_RECOVERY_REQUEST_UNAVAILABLE' }, 'Password recovery request unavailable');
        res.json({ message: 'If that email is registered, a password reset link has been sent.' });
    }
});

/** Privacy/retention purge requires reviewed closeout; never cascade-delete a business via Auth. */
router.delete('/account', authenticateToken, (_req, res) => res.status(409).json({
    error: 'Account deletion is disabled to preserve business obligations and financial history. Contact the operator for a reviewed closure/privacy request.',
    code: 'ACCOUNT_DELETION_DISABLED',
}));

export default router;
