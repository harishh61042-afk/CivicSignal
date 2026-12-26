export type Role = 'citizen' | 'administrator' | 'field_worker';
export type User = { id: string; email: string; fullName: string; role: Role; preferredLanguage?: 'en'|'te'|'hi' };
export type Complaint = {
  id: string; reference: string; title: string; description?: string; additionalDetails?: string; landmark?: string; category: string; status: string;
  priorityScore: number; priorityLevel: string; aiStatus?: string; createdAt: string;
  latitude: number; longitude: number; imageCount?: number; suggestedCategory?: string;
  aiSimilarity?: number; aiExplanation?: string; aiAlternatives?: Array<{ category: string; similarity: number }>; visionAnalysis?: Record<string, unknown>; priorityOverrideReason?: string;
  priorityBreakdown?: Record<string, number>; images?: Array<{ id: string; role: string; url: string; sha256?: string|null; reuseCount?: number; reviewDecision?: 'accepted'|'rejected'|null; reviewNote?: string|null }>;
  resolutionDeadline?: string | null; slaStatus?: 'on_track'|'approaching'|'overdue'|'closed'; slaTargetHours?: number; slaExtensionCount?: number; slaExtensionReason?: string | null;
  timeline?: Array<{ previousStatus?: string; newStatus: string; note?: string; createdAt: string; actorName?: string }>;
  duplicateCandidates?: Array<{ id: string; complaintId: string; reference: string; title: string; category: string; status: string; score: number; distanceMeters: number; decision: string; factors: Record<string, unknown> }>;
  assignments?: Array<{ id: string; workerId: string; workerName: string; status: string; acceptedAt?: string | null }>;
  permissions?: { canEdit: boolean; canUpdateProgress: boolean; canAccept?: boolean; canReview: boolean; canMessage?: boolean };
  reporterId?: string;
};

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
const configuredApiUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1';
const apiUrl = new URL(configuredApiUrl, typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173');

// Keep local web and API requests on the same hostname so strict session cookies
// are sent whether the user opened the app through localhost or 127.0.0.1.
if (typeof window !== 'undefined'
  && LOCAL_HOSTS.has(window.location.hostname)
  && LOCAL_HOSTS.has(apiUrl.hostname)) {
  apiUrl.hostname = window.location.hostname;
}

export const API_URL = apiUrl.toString().replace(/\/$/, '');
let refreshInFlight: Promise<boolean> | null = null;
const noRefreshPaths = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/guest-login',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
]);

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_URL}/auth/refresh`, { method: 'POST', credentials: 'include' })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

export async function api<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const isForm = options.body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      credentials: 'include',
      headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), ...options.headers },
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new ApiError('The CivicSignal API is unreachable. Start the API and database services, then try again.', 0);
    }
    throw error;
  }
  const pathWithoutQuery = path.split('?')[0];
  if (response.status === 401 && retry && !noRefreshPaths.has(pathWithoutQuery)) {
    if (await refreshSession()) return api<T>(path, options, false);
  }
  if (response.status === 204) return undefined as T;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof body === 'object' && body && 'message' in body
      ? Array.isArray((body as { message: unknown }).message) ? (body as { message: string[] }).message.join(' ') : String((body as { message: unknown }).message)
      : `Request failed (${response.status}).`;
    throw new ApiError(message, response.status);
  }
  return body as T;
}

export async function upload<T>(path:string,form:FormData,onProgress:(percent:number)=>void,retry=true,headers:Record<string,string>={}):Promise<T>{
  const execute=()=>new Promise<{status:number;body:unknown}>((resolve,reject)=>{
    const request=new XMLHttpRequest();
    request.open('POST',`${API_URL}${path}`);
    request.withCredentials=true;
    for(const [name,value] of Object.entries(headers))request.setRequestHeader(name,value);
    request.upload.onprogress=(event)=>{if(event.lengthComputable)onProgress(Math.round((event.loaded/event.total)*100));};
    request.onload=()=>{let body:unknown=null;try{body=request.responseText?JSON.parse(request.responseText):null;}catch{body=null;}resolve({status:request.status,body});};
    request.onerror=()=>reject(new ApiError('Network error while uploading photos.',0));
    request.onabort=()=>reject(new ApiError('Photo upload was cancelled.',0));
    request.send(form);
  });
  let result=await execute();
  if(result.status===401&&retry&&await refreshSession())result=await execute();
  if(result.status<200||result.status>=300){
    const body=result.body as {message?:unknown}|null;
    const message=Array.isArray(body?.message)?body.message.join(' '):typeof body?.message==='string'?body.message:`Upload failed (${result.status}).`;
    throw new ApiError(message,result.status);
  }
  onProgress(100);
  return result.body as T;
}

export function fileUrl(path: string): string { return `${API_URL.replace(/\/api\/v1$/, '')}${path}`; }
