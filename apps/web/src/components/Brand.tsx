import { Activity } from 'lucide-react';
import { Link } from 'react-router-dom';

export function Brand({compact=false}:{compact?:boolean}){
  return <Link to={useCurrentHome()} className="brand" aria-label="CivicSignal home"><span className="brand-mark"><Activity size={19} strokeWidth={2.4}/></span>{!compact&&<span className="brand-copy"><strong>CivicSignal</strong><small>Civic Operations</small></span>}</Link>;
}

function useCurrentHome(){return '/';}
