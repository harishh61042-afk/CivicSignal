import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CheckCircle2, X, XCircle } from 'lucide-react';

type ToastItem = { id:number; message:string; kind:'success'|'error' };
type ToastValue = { push(message:string,kind?:'success'|'error'):void };
const ToastContext=createContext<ToastValue|null>(null);

export function ToastProvider({children}:{children:ReactNode}){
  const [items,setItems]=useState<ToastItem[]>([]);
  const push=useCallback((message:string,kind:'success'|'error'='success')=>{
    const id=Date.now()+Math.random();setItems((current)=>[...current,{id,message,kind}]);
    window.setTimeout(()=>setItems((current)=>current.filter((item)=>item.id!==id)),5000);
  },[]);
  const value=useMemo(()=>({push}),[push]);
  return <ToastContext.Provider value={value}>{children}<div className="toast-stack" aria-live="polite" aria-atomic="false">{items.map((item)=><div className={`toast toast-${item.kind}`} key={item.id}>{item.kind==='success'?<CheckCircle2 size={18}/>:<XCircle size={18}/>}<span>{item.message}</span><button aria-label="Dismiss message" onClick={()=>setItems((current)=>current.filter((entry)=>entry.id!==item.id))}><X size={16}/></button></div>)}</div></ToastContext.Provider>;
}
export function useToast(){const context=useContext(ToastContext);if(!context)throw new Error('useToast must be inside ToastProvider.');return context;}
