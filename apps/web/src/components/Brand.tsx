import { Activity } from 'lucide-react';
import { Link } from 'react-router-dom';

export function Brand({compact=false}:{compact?:boolean}){
  return <Link to={useCurrentHome()} className="brand" aria-label="CivicSignal home"><span className="brand-mark"><Activity size={21} strokeWidth={2.3}/></span>{!compact&&<span className="brand-copy"><strong>CivicSignal</strong><small>Public issue response</small></span>}</Link>;
}

function useCurrentHome(){return '/';}
