import { useEffect, useState, type FormEvent } from 'react';
import { Activity, Filter, RefreshCw } from 'lucide-react';
import { api, ApiError } from '../api';
import { MapView, type MapPoint } from '../components/MapView';
import { WorkspaceLoading } from '../components/WorkspaceLoading';

type Hotspot={category:string;categoryLabel:string;reports:number;critical:number;high:number;resolved:number;firstReport:string;lastReport:string;latitude:number;longitude:number;priorityIndicator:string};
type HotspotResult={algorithm:string;distanceModel:string;filters:{from:string;to:string;category:string|null;epsilonMeters:number;minimumReports:number};clusterCount:number;clusters:Hotspot[];insufficientData:boolean};
const categories=[['road_damage','Road damage'],['water_leakage','Water leakage'],['garbage_accumulation','Garbage accumulation'],['streetlight_malfunction','Streetlight malfunction'],['drainage_issue','Drainage issue'],['sewage_problem','Sewage problem'],['public_infrastructure_damage','Public infrastructure damage'],['other','Other municipal issue']];

function initialDate(){return new Date(Date.now()-365*24*60*60*1000).toISOString().slice(0,10);}

export function HotspotsPage(){
  const [from,setFrom]=useState(initialDate());const [to,setTo]=useState(new Date().toISOString().slice(0,10));
  const [category,setCategory]=useState('');const [epsilonMeters,setEpsilonMeters]=useState(500);const [minimumReports,setMinimumReports]=useState(3);
  const [result,setResult]=useState<HotspotResult|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
  async function load(){
    setLoading(true);setError('');const query=new URLSearchParams({from,to,epsilonMeters:String(epsilonMeters),minimumReports:String(minimumReports)});if(category)query.set('category',category);
    try{setResult(await api<HotspotResult>(`/analytics/hotspots?${query.toString()}`));}catch(e){setError(e instanceof ApiError?e.message:'Hotspot analysis could not be loaded.');}finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  function submit(event:FormEvent){event.preventDefault();void load();}
  const points:MapPoint[]=result?.clusters.map((row,index)=>({id:`hotspot-${index}`,reference:row.categoryLabel,title:`${row.reports} reports in this cluster`,latitude:row.latitude,longitude:row.longitude,priorityLevel:row.priorityIndicator,status:`${row.critical} critical, ${row.high} high`}))??[];

  return <div className="page-stack"><div className="page-heading"><div><span className="eyebrow">POSTGIS SPATIAL ANALYSIS</span><h1>Issue hotspots</h1><p>Clusters are calculated from stored complaint coordinates and filtered report history.</p></div><button className="button button-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={16}/> Refresh</button></div>
    <form className="hotspot-filters panel" onSubmit={submit}><label className="field"><span>From</span><input type="date" value={from} max={to} onChange={event=>setFrom(event.target.value)} required/></label><label className="field"><span>Through</span><input type="date" value={to} min={from} max={new Date().toISOString().slice(0,10)} onChange={event=>setTo(event.target.value)} required/></label><label className="field"><span>Issue category</span><select value={category} onChange={event=>setCategory(event.target.value)}><option value="">All categories</option>{categories.map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label><label className="field"><span>Cluster radius (meters)</span><input type="number" min="100" max="5000" step="50" value={epsilonMeters} onChange={event=>setEpsilonMeters(Number(event.target.value))} required/></label><label className="field"><span>Minimum reports per cluster</span><input type="number" min="2" max="100" value={minimumReports} onChange={event=>setMinimumReports(Number(event.target.value))} required/></label><button className="button button-primary" disabled={loading}><Filter size={16}/>{loading?'Analyzing…':'Apply filters'}</button></form>
    {error&&<div className="inline-alert" role="alert">{error}<button onClick={()=>void load()}>Retry</button></div>}
    {loading&&!result?<WorkspaceLoading label="Analyzing complaint clusters"/>:result&&<>
      <div className="hotspot-summary"><article className="metric-card"><span className="metric-icon metric-amber"><Activity size={19}/></span><div className="metric-label">Clusters found</div><strong className="metric-value">{result.clusterCount}</strong></article><div className="hotspot-method"><strong>{result.algorithm}</strong><p>{result.distanceModel}</p><p>Groups with fewer than {result.filters.minimumReports} reports are not shown.</p></div></div>
      {result.insufficientData?<section className="panel empty-state"><span className="empty-icon"><Activity size={20}/></span><h2>No report clusters meet these settings</h2><p>Use a larger radius or lower the minimum reports, or widen the date range. No sample locations are added to this view.</p></section>:<><section className="panel hotspot-map-panel"><div className="panel-heading"><div><h2>Hotspot map</h2><p>Markers show cluster centroids. A marker is an analytical summary, not a reported address.</p></div></div><MapView points={points} className="hotspot-map"/></section><section className="panel table-panel"><div className="panel-heading"><div><h2>Cluster summaries</h2><p>{result.clusterCount} category-specific groups</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Category</th><th>Reports</th><th>Critical</th><th>High</th><th>Resolved</th><th>Observed range</th><th>Signal</th></tr></thead><tbody>{result.clusters.map((row,index)=><tr key={`${row.category}-${index}`}><td>{row.categoryLabel}</td><td>{row.reports}</td><td>{row.critical}</td><td>{row.high}</td><td>{row.resolved}</td><td>{new Date(row.firstReport).toLocaleDateString()} – {new Date(row.lastReport).toLocaleDateString()}</td><td><span className={`status-badge status-${row.priorityIndicator}`}>{row.priorityIndicator}</span></td></tr>)}</tbody></table></div></section></>}
    </>}
  </div>;
}
