import { useEffect, useState, type FormEvent } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowLeft, Download, Printer, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import { MapView, type MapPoint } from '../components/MapView';
import { WorkspaceLoading } from '../components/WorkspaceLoading';

type PublicMetrics={total:number;resolved:number;pending:number;resolutionRate:number;averageResolutionHours:number|null};
type Aggregate={total:number;resolved:number};
type TransparencyData={period:{from:string;to:string};minimumGroupSize:number;metrics:PublicMetrics|null;departments:Array<Aggregate&{department:string}>;categories:Array<Aggregate&{category:string;label:string}>;monthly:Array<{month:string;reported:number;resolved:number}>;mapCells:Array<{latitude:number;longitude:number;total:number;resolved:number}>;insufficientData:boolean;notice:string};

function firstOfYear():string { return `${new Date().getFullYear()}-01-01`; }

export function TransparencyPage(){
  const [from,setFrom]=useState(firstOfYear());
  const [to,setTo]=useState(new Date().toISOString().slice(0,10));
  const [range,setRange]=useState({from:firstOfYear(),to:new Date().toISOString().slice(0,10)});
  const [data,setData]=useState<TransparencyData|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');

  async function load(selected=range){
    setLoading(true);setError('');
    const query=new URLSearchParams({from:selected.from,to:selected.to});
    try{setData(await api<TransparencyData>(`/analytics/public-transparency?${query.toString()}`));}
    catch(e){setError(e instanceof ApiError?e.message:'Public statistics could not be loaded.');}
    finally{setLoading(false);}
  }

  useEffect(()=>{void load({from:firstOfYear(),to:new Date().toISOString().slice(0,10)});},[]);
  function submit(event:FormEvent){event.preventDefault();const next={from,to};setRange(next);void load(next);}
  const mapPoints:MapPoint[]=data?.mapCells.map((cell,index)=>({id:`aggregate-${index}`,reference:'Aggregated area',title:`${cell.total} reports in this 1 km cell`,latitude:cell.latitude,longitude:cell.longitude,priorityLevel:cell.total>=20?'critical':cell.total>=10?'high':'medium',status:`${cell.resolved} resolved`}))??[];

  return <article className="transparency-page">
    <header className="transparency-heading"><span className="eyebrow">PUBLIC INFORMATION</span><h1>Service transparency</h1><p>Aggregated CivicSignal report statistics for the selected period.</p><div className="transparency-actions"><Link className="button button-secondary button-small" to="/"><ArrowLeft size={15}/> Back to home</Link><button className="button button-secondary button-small" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button><button className="button button-secondary button-small" onClick={()=>window.print()}><Printer size={15}/> Print report</button></div></header>
    <form className="transparency-filters" onSubmit={submit}><label className="field"><span>From</span><input type="date" value={from} max={to} onChange={event=>setFrom(event.target.value)} required/></label><label className="field"><span>Through</span><input type="date" value={to} min={from} max={new Date().toISOString().slice(0,10)} onChange={event=>setTo(event.target.value)} required/></label><button className="button button-primary button-small" disabled={loading}><Download size={15}/>{loading?'Updating…':'Apply dates'}</button></form>
    {error&&<div className="inline-alert" role="alert">{error}<button onClick={()=>void load()}>Retry</button></div>}
    {loading&&!data?<WorkspaceLoading label="Loading public aggregate statistics"/>:data?.insufficientData?<section className="panel transparency-insufficient"><h2>Not enough reports to publish statistics</h2><p>At least {data.minimumGroupSize} reports are needed for this period. Smaller groups and map areas are suppressed to reduce the chance of identifying a reporter.</p></section>:data?.metrics&&<>
      <section className="metrics-grid transparency-metrics" aria-label="Aggregate report statistics"><article className="metric-card"><div className="metric-label">Reports</div><strong className="metric-value">{data.metrics.total.toLocaleString()}</strong></article><article className="metric-card"><div className="metric-label">Resolved</div><strong className="metric-value">{data.metrics.resolved.toLocaleString()}</strong></article><article className="metric-card"><div className="metric-label">Pending review or work</div><strong className="metric-value">{data.metrics.pending.toLocaleString()}</strong></article><article className="metric-card"><div className="metric-label">Resolution rate</div><strong className="metric-value">{data.metrics.resolutionRate}%</strong></article></section>
      <section className="transparency-grid"><section className="panel chart-panel"><div className="panel-heading"><div><h2>Monthly reports</h2><p>Months with at least {data.minimumGroupSize} reports</p></div></div>{data.monthly.length?<><div className="chart-accessible-summary">Monthly reported and resolved counts. A data table follows the chart.</div><ResponsiveContainer width="100%" height={290}><BarChart data={data.monthly} accessibilityLayer margin={{left:-18,right:12}}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="month" tickFormatter={value=>new Date(`${value}T00:00:00`).toLocaleDateString(undefined,{month:'short',year:'2-digit'})}/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="reported" name="Reported" fill="#e2c33f" radius={[3,3,0,0]}/><Bar dataKey="resolved" name="Resolved" fill="#292a27" radius={[3,3,0,0]}/></BarChart></ResponsiveContainer><table className="data-table transparency-data-table"><caption>Monthly totals</caption><thead><tr><th>Month</th><th>Reported</th><th>Resolved</th></tr></thead><tbody>{data.monthly.map(row=><tr key={row.month}><td>{new Date(`${row.month}T00:00:00`).toLocaleDateString(undefined,{month:'long',year:'numeric'})}</td><td>{row.reported}</td><td>{row.resolved}</td></tr>)}</tbody></table></>:<p>No month has enough reports for this period.</p>}</section>
      <section className="panel chart-panel"><div className="panel-heading"><div><h2>By department</h2><p>Groups below {data.minimumGroupSize} reports are hidden</p></div></div>{data.departments.length?<div className="table-scroll"><table className="data-table"><thead><tr><th>Department</th><th>Reports</th><th>Resolved</th></tr></thead><tbody>{data.departments.map(row=><tr key={row.department}><td>{row.department}</td><td>{row.total}</td><td>{row.resolved}</td></tr>)}</tbody></table></div>:<p>No department group meets the publication threshold.</p>}<div className="panel-heading transparency-subheading"><div><h2>By category</h2><p>Only groups with at least {data.minimumGroupSize} reports are shown</p></div></div>{data.categories.length?<div className="table-scroll"><table className="data-table"><thead><tr><th>Category</th><th>Reports</th><th>Resolved</th></tr></thead><tbody>{data.categories.map(row=><tr key={row.category}><td>{row.label}</td><td>{row.total}</td><td>{row.resolved}</td></tr>)}</tbody></table></div>:<p>No category group meets the publication threshold.</p>}</section></section>
      <section className="panel transparency-map-panel"><div className="panel-heading"><div><h2>Aggregated report areas</h2><p>Each marker represents a 1 km grid cell with at least {data.minimumGroupSize} reports. It does not show report locations.</p></div></div>{mapPoints.length?<MapView points={mapPoints} className="transparency-map"/>:<p>No map cell meets the publication threshold.</p>}</section>
      {data.metrics.averageResolutionHours!==null&&<p className="transparency-average">Average elapsed time to recorded resolution: {data.metrics.averageResolutionHours} hours.</p>}
    </>}
    <p className="transparency-notice">{data?.notice??'CivicSignal is an academic project. These statistics are not issued or verified by a municipal government. Report counts are grouped and small groups are suppressed.'}</p>
  </article>;
}
