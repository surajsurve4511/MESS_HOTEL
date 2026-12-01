import { API_BASE } from '../../lib/apiBase';
import supabase from '../../lib/supabase';
/** Typed platform HTTP client with runtime response validation. Codex, 2026-10-01. */
import { z } from 'zod'

/** Keep authority failures distinguishable from transient transport errors. */
export class PlatformRequestError extends Error {
  readonly status:number
  readonly code?:string
  readonly outcome?:string
  constructor(message:string,status:number,code?:string,outcome?:string) { super(message);this.status=status;this.code=code;this.outcome=outcome }
}

/** Bearer credentials are sent only to the configured app API; guests use stay headers. */
export async function platformRequest<T>(path:string,schema:z.ZodType<T>,body?:unknown,guestToken?:string,method?:string,signal?:AbortSignal):Promise<T> {
  const headers:Record<string,string>={ 'Content-Type':'application/json' }
  if (guestToken) headers['x-stay-token']=guestToken
  else {
    let token=localStorage.getItem('messmaster-token')
    if (!token) {
      try {
        const session = (await supabase.auth.getSession()).data?.session
        if (session?.access_token) {
          token = session.access_token
          localStorage.setItem('messmaster-token', token)
        }
      } catch { /* Send no bearer token; the server must reject protected requests. */ }
    }
    if (token) headers.Authorization=`Bearer ${token}`
  }
  const base=API_BASE
  let response: Response | null = null
  try {
    response=await fetch(`${base}${path}`,{
      method:method || (body===undefined ? 'GET':'POST'),headers,body:body===undefined ? undefined:JSON.stringify(body),signal,cache:'no-store',
    })
  } catch {
    if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError')
    response = null
  }
  if (!response || !response.ok) {
    const status = response ? response.status : 503
    const value:unknown=response ? await response.json().catch(() => null) : null
    const error=z.object({ error:z.string(),code:z.string().optional(),outcome:z.string().optional() }).safeParse(value)
    throw new PlatformRequestError(error.success ? error.data.error:'The request could not be completed',status,error.success ? error.data.code:undefined,error.success ? error.data.outcome:undefined)
  }
  const value:unknown=await response.json()
  return schema.parse(value)
}
