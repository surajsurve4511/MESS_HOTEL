/** Fixed-pilot transport; normal authenticated API error handling. Codex, 2026-10-16. */
import {apiRequest} from '@/lib/api'
import {mealSessionSchema,mealSessionsSchema,mealRedemptionSchema,mealParticipationSchema,fixedStatementSchema,type MealSession,type MealSessionCounts,type MealRedemption,type FixedMemberStatement} from '@hospitalityos/contracts/fixed-pilot'
export type {MealSessionCounts as MealSession,MealRedemption as Redemption,FixedMemberStatement as MemberStatement}
export const fixedPilotApi={
 sessions:(messId:string,date:string)=>apiRequest<MealSessionCounts[]>(`/mess/sessions?messId=${encodeURIComponent(messId)}&date=${encodeURIComponent(date)}`).then(data=>mealSessionsSchema.parse(data)),
 configure:(input:{messId:string;date:string;mealType:string;opensAt:string;cutoffAt:string;closesAt:string;lateCapacity:number})=>apiRequest<MealSession>('/mess/sessions',{method:'POST',body:JSON.stringify(input)}).then(data=>mealSessionSchema.parse(data)),
 close:(messId:string,sessionId:string)=>apiRequest<MealSession>('/mess/sessions/close',{method:'POST',body:JSON.stringify({messId,sessionId})}).then(data=>mealSessionSchema.parse(data)),
 redeem:(input:{messId:string;sessionId:string;subscriberId:string;key:string;lateReason:string|null})=>apiRequest<MealRedemption>('/mess/sessions/redemptions',{method:'POST',body:JSON.stringify(input)}).then(data=>mealRedemptionSchema.parse(data)),
 participation:(input:{messId:string;sessionId:string;subscriberId:string;key:string;participating:boolean})=>apiRequest('/mess/sessions/participation',{method:'POST',body:JSON.stringify(input)}).then(data=>mealParticipationSchema.parse(data)),
 statement:(memberId:string,page:number)=>apiRequest<FixedMemberStatement>(`/mess/members/${encodeURIComponent(memberId)}/statement?page=${page}`).then(data=>fixedStatementSchema.parse(data)),
}
