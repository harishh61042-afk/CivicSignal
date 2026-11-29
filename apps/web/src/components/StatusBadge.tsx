import { CheckCircle2, CircleDot, Clock3, Wrench } from 'lucide-react';

const names:Record<string,string>={submitted:'Submitted',under_review:'Under review',verified:'Verified',assigned:'Assigned',in_progress:'In progress',pending_verification:'Pending verification',resolved:'Resolved',duplicate_linked:'Linked duplicate',rejected:'Rejected',blocked:'Blocked',reopened:'Reopened'};
const icons:Record<string,typeof CircleDot>={resolved:CheckCircle2,in_progress:Wrench,pending_verification:Clock3,submitted:CircleDot};
export function StatusBadge({status}:{status:string}){const Icon=icons[status]??CircleDot;return <span className={`status-badge status-${status}`}><Icon size={14}/>{names[status]??status.replaceAll('_',' ')}</span>;}
export function PriorityBadge({level}:{level:string}){return <span className={`priority-badge priority-${level}`}>{level} priority</span>;}
export function CategoryLabel({category}:{category:string}){return <span className="category-label">{category.replaceAll('_',' ')}</span>;}
