/** Resolve location from the actual StayServe resource, never a client-supplied override. Codex, 2026-10-03. */
import {z} from 'zod';
import supabaseAdmin from '../../platform/data/supabase.js';
import {requireMessAccess} from '../../lib/authz.js';
const uuid=z.string().uuid();
/** Runs before staff handlers; guest capability endpoints are intentionally separate. */
export async function requireServiceLocation(req,res,next) {
    try {
        const parts=req.path.split('/').filter(Boolean);
        let locationId;
        if(req.method==='GET' && (parts.length===0 || parts[0]==='pms')) locationId=req.query.messId;
        else if(req.method==='POST' && ['rooms','menu'].includes(parts[0]) && parts.length===1) locationId=req.body.messId;
        else {
            const kind=parts[0];const id=kind==='stays' && parts.length===1?req.body.roomId:parts[1];
            if(!uuid.safeParse(id).success)return res.status(400).json({error:'Valid resource ID required'});
            const table=kind==='menu'?'service_menu_items':kind==='orders'?'service_orders':kind==='stays'?(parts.length===1?'hotel_rooms':'hotel_stays'):null;
            if(!table)return next();
            const columns=table==='hotel_stays'?'hotel_rooms!inner(mess_id)':'mess_id';
            const {data,error}=await supabaseAdmin.from(table).select(columns).eq('id',id).eq('org_id',req.user.org_id).maybeSingle();
            if(error)throw error;
            if(!data)return res.status(404).json({error:'Resource unavailable'});
            locationId=table==='hotel_stays'?data.hotel_rooms?.mess_id:data.mess_id;
        }
        if(!uuid.safeParse(locationId).success)return res.status(400).json({error:'Valid property location required'});
        if(!await requireMessAccess(req,res,locationId,['admin','manager']))return;
        req.serviceMessId=locationId;next();
    } catch {return res.status(503).json({error:'Property access could not be verified'});}
}
