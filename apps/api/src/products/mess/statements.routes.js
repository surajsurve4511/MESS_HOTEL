import {fixedStatementSchema} from '@hospitalityos/contracts/fixed-pilot';
/** Operator-only consolidated fixed member statement. Codex, 2026-10-16. */
import {Router} from 'express';
import {z} from 'zod';
import db from '../../platform/data/supabase.js';
import {validate} from '../../platform/security/validate.js';
const router=Router();
router.get('/:id/statement',validate({params:z.object({id:z.uuid()}).strict(),query:z.object({page:z.coerce.number().int().min(1).max(1000000).default(1)}).strict()}),async(req,res)=>{
    res.set('Cache-Control','no-store');
    try {
        const {data,error}=await db.rpc('read_fixed_member_statement',{p_org:req.user.org_id,p_actor:req.user.id,p_member:req.params.id,p_page:req.query.page});
        const parsed=fixedStatementSchema.safeParse(data);
        if(!error&&parsed.success&&parsed.data.memberId===req.params.id&&parsed.data.page===req.query.page)return res.json({data:parsed.data,error:null});
        if(error?.message==='STATEMENT_NOT_FOUND')return res.status(404).json({error:'Fixed member not found.'});
        if(error?.message==='REFUND_ACCESS_DENIED')return res.status(403).json({error:'Manager access required.'});
    } catch { /* A missing ledger is unavailable, never an empty statement. */ }
    return res.status(503).json({error:'Member statement unavailable.',code:'STATEMENT_UNAVAILABLE'});
});
export default router;
