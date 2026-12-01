import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import { requireMessAccess } from '../../lib/authz.js';
import { z } from 'zod';
import { validate } from '../../platform/security/validate.js';
import {fixedContractSelection,serviceEntitlement} from './fixedEntitlement.js';

const router = express.Router();
const markBody=z.object({messId:z.string().uuid(),mealType:z.enum(['breakfast','lunch','snacks','dinner']),date:z.iso.date().optional(),status:z.enum(['present','absent'])});

// GET /api/attendance?messId&date — Daily attendance grid
router.get('/', async (req, res) => {
    try {
        const { messId, date } = req.query;
        if (!messId) return res.status(400).json({ error: 'messId required' });
        
        if (!await requireMessAccess(req,res,messId,['admin','manager','staff'])) return;

        const targetDate = date || new Date().toISOString().split('T')[0];

        // Get all active subscribers for this mess
        const { data: subscribers,error:subscriberError } = await supabaseAdmin
            .from('subscribers')
            .select(`id, plan_id, billing_mode, status, start_date, end_date, profiles!profile_id(name, phone), subscription_plans(name, meals_included), ${fixedContractSelection}`)
            .eq('mess_id', messId)
            .or('status.eq.active,billing_mode.eq.fixed_period_v1');
        if(subscriberError)throw subscriberError;

        // Get existing attendance records for the date
        const { data: attendance,error:attendanceError } = await supabaseAdmin
            .from('subscriber_attendance')
            .select('*')
            .eq('mess_id', messId)
            .eq('date', targetDate);
        if(attendanceError)throw attendanceError;

        const attendanceMap = {};
        for (const rec of (attendance || [])) {
            attendanceMap[`${rec.subscriber_id}_${rec.meal_type}`] = rec;
        }

        const eligibleSubscribers = (subscribers || []).filter(sub => serviceEntitlement(sub,targetDate));
        const grid = eligibleSubscribers.map(sub => {
            const entitlement=serviceEntitlement(sub,targetDate);
            const meals = entitlement.meals;
            const mealStatuses = {};
            for (const meal of ['breakfast', 'lunch', 'snacks', 'dinner']) {
                const key = `${sub.id}_${meal}`;
                const rec = attendanceMap[key];
                mealStatuses[meal] = {
                    included: meals.includes(meal),
                    status: rec?.status || null,
                    id: rec?.id || null,
                };
            }
            return {
                subscriber_id: sub.id,
                billing_mode: sub.billing_mode,
                name: sub.profiles?.name,
                phone: sub.profiles?.phone,
                plan_name: entitlement.name,
                meals: mealStatuses,
            };
        });

        const totalActive = eligibleSubscribers.length;
        const markedCount = (attendance || []).filter(r => r.status === 'present').length;
        const absentCount = (attendance || []).filter(r => r.status === 'absent').length;

        res.json({
            date: targetDate, totalSubscribers: totalActive,
            presentCount: markedCount, absentCount, grid,
        });
    } catch (err) {
        console.error('Attendance grid error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/attendance/mark — Mark single subscriber for a meal
router.post('/mark', validate({body:markBody.extend({subscriberId:z.string().uuid()}).strict()}), async (req, res) => {
    try {
        const { messId, subscriberId, mealType, date, status } = req.body;
        const userId = req.user.id;

        if (!messId || !subscriberId || !mealType || !status) {
            return res.status(400).json({ error: 'messId, subscriberId, mealType, status required' });
        }

        if (!await requireMessAccess(req,res,messId,['admin','manager','staff'])) return;

        const targetDate = date || new Date().toISOString().split('T')[0];
        const now = new Date().toISOString();

        // Check if meal type is allowed by subscriber's plan
        const { data: subscriber,error:subscriberError } = await supabaseAdmin
            .from('subscribers')
            .select(`billing_mode,status,start_date,end_date,subscription_plans(name,meals_included),${fixedContractSelection}`)
            .eq('id', subscriberId)
            .eq('mess_id', messId)
            .single();
        if(subscriberError && subscriberError.code!=='PGRST116')throw subscriberError;
            
        if (!subscriber) {
            return res.status(404).json({ error: 'Subscriber or plan not found' });
        }
        
        if(subscriber.billing_mode==='fixed_period_v1')return res.status(409).json({error:'Use session redemption for fixed memberships.',code:'FIXED_REDEMPTION_REQUIRED'});
        const entitlement=serviceEntitlement(subscriber,targetDate);
        if(!entitlement)return res.status(409).json({error:'No paid or credit-approved membership covers this date.'});
        const allowedMeals = entitlement.meals;
        const isAllowed = allowedMeals.some(m => m.toLowerCase() === mealType.toLowerCase());
        
        if (!isAllowed) {
            return res.status(403).json({ error: `Limit reached/Exhausted: ${mealType} not included in plan` });
        }

        const { data: existing } = await supabaseAdmin
            .from('subscriber_attendance')
            .select('id')
            .eq('subscriber_id', subscriberId)
            .eq('date', targetDate)
            .eq('meal_type', mealType)
            .single();

        if (existing) {
            const {error}=await supabaseAdmin.from('subscriber_attendance')
                .update({ status, marked_by: userId, marked_at: now })
                .eq('id', existing.id);
            if(error)throw error;
        } else {
            const {error}=await supabaseAdmin.from('subscriber_attendance')
                .insert({
                    mess_id: messId, subscriber_id: subscriberId,
                    date: targetDate, meal_type: mealType,
                    status, marked_by: userId, marked_at: now,
                });
            if(error)throw error;
        }

        res.json({ message: `Marked ${status}` });
    } catch (err) {
        console.error('Mark attendance error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/attendance/bulk-mark — Bulk mark all subscribers for a meal
router.post('/bulk-mark', validate({body:markBody.strict()}), async (req, res) => {
    try {
        const { messId, mealType, date, status } = req.body;
        const userId = req.user.id;

        if (!messId || !mealType || !status) {
            return res.status(400).json({ error: 'messId, mealType, status required' });
        }

        if (!await requireMessAccess(req,res,messId,['admin','manager','staff'])) return;

        const targetDate = date || new Date().toISOString().split('T')[0];
        const now = new Date().toISOString();

        // Get active subscribers whose plan includes this meal
        const { data: subs,error:subscriberError } = await supabaseAdmin
            .from('subscribers')
            .select(`id,billing_mode,status,start_date,end_date,subscription_plans(name,meals_included),${fixedContractSelection}`)
            .eq('mess_id', messId)
            .or('status.eq.active,billing_mode.eq.fixed_period_v1');
        if(subscriberError)throw subscriberError;

        if((subs||[]).some(sub=>sub.billing_mode==='fixed_period_v1'))return res.status(409).json({error:'Redeem fixed memberships individually in the meal session.',code:'FIXED_REDEMPTION_REQUIRED'});
        let count = 0;
        for (const sub of (subs || [])) {
            const entitlement=serviceEntitlement(sub,targetDate);
            if(!entitlement)continue;
            const meals = entitlement.meals;
            if (!meals.includes(mealType)) continue;

            const { data: existing } = await supabaseAdmin
                .from('subscriber_attendance')
                .select('id')
                .eq('subscriber_id', sub.id)
                .eq('date', targetDate)
                .eq('meal_type', mealType)
                .single();

            if (existing) {
                const {error}=await supabaseAdmin.from('subscriber_attendance')
                    .update({ status, marked_by: userId, marked_at: now })
                    .eq('id', existing.id);
                if(error)throw error;
            } else {
                const {error}=await supabaseAdmin.from('subscriber_attendance')
                    .insert({
                        mess_id: messId, subscriber_id: sub.id,
                        date: targetDate, meal_type: mealType,
                        status, marked_by: userId, marked_at: now,
                    });
                if(error)throw error;
            }
            count++;
        }

        res.json({ message: `Marked ${count} subscribers as ${status} for ${mealType}` });
    } catch (err) {
        console.error('Bulk mark error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
