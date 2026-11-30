import { Bell, ChevronDown, ClipboardList, Clock3, FilePlus2, LayoutDashboard, LogOut, MapPinned, Menu, Moon, Route as RoutePath, Settings, ShieldCheck, Sun, TrendingUp, Users, X } from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { useTheme } from '../theme';
import { Brand } from './Brand';
import { LanguageSelect } from './LanguageSelect';
import { useLocale, type LocaleKey } from '../locale';

type LinkItem={to:string,label:string,icon:typeof LayoutDashboard,end?:boolean};
const routeNames:Record<string,string>={'/app':'Overview','/report':'Report an issue','/complaints':'Issue reports','/nearby':'Nearby issues','/admin/workers':'Field workers','/admin/duplicates':'Duplicate review','/admin/analytics':'Analytics','/admin/hotspots':'Issue hotspots','/admin/sla':'Response targets','/admin/routes':'Route sequence','/admin/predictive-maintenance':'Predictive maintenance','/admin/privacy':'Account data requests','/admin/audit':'Audit history','/notifications':'Notifications','/profile':'Account settings'};

export function AppShell(){
  const {user,logout}=useAuth();const {theme,toggle}=useTheme();const navigate=useNavigate();const location=useLocation();
  const {t}=useLocale();
  const [mobileOpen,setMobileOpen]=useState(false);const [unread,setUnread]=useState(0);const [menuOpen,setMenuOpen]=useState(false);
  const nav:LinkItem[]=user?.role==='administrator'?
    [{to:'/app',label:'Overview',icon:LayoutDashboard,end:true},{to:'/complaints',label:'All issue reports',icon:ClipboardList},{to:'/admin/duplicates',label:'Duplicate review',icon:ShieldCheck},{to:'/admin/workers',label:'Field workers',icon:Users},{to:'/admin/analytics',label:'Analytics & reports',icon:MapPinned},{to:'/admin/hotspots',label:'Issue hotspots',icon:MapPinned},{to:'/admin/sla',label:'Response targets',icon:Clock3},{to:'/admin/routes',label:'Route sequence',icon:RoutePath},{to:'/admin/predictive-maintenance',label:'Predictive maintenance',icon:TrendingUp},{to:'/admin/privacy',label:'Data requests',icon:ShieldCheck},{to:'/admin/audit',label:'Audit history',icon:Settings}]:
    user?.role==='field_worker'?
    [{to:'/app',label:'My dashboard',icon:LayoutDashboard,end:true},{to:'/complaints',label:'Assigned tasks',icon:ClipboardList}]:
    [{to:'/app',label:'My dashboard',icon:LayoutDashboard,end:true},{to:'/report',label:'Report an issue',icon:FilePlus2},{to:'/complaints',label:'My reports',icon:ClipboardList},{to:'/nearby',label:'Nearby issues',icon:MapPinned}];
  useEffect(()=>{const refresh=()=>api<{unreadCount:number}>('/notifications').then((data)=>setUnread(data.unreadCount)).catch(()=>undefined);void refresh();const interval=window.setInterval(refresh,30_000);window.addEventListener('civicsignal:complaint-changed',refresh);return()=>{window.clearInterval(interval);window.removeEventListener('civicsignal:complaint-changed',refresh);};},[location.pathname]);
  useEffect(()=>{setMobileOpen(false);setMenuOpen(false);},[location.pathname]);
  const pageName=routeNames[location.pathname]??location.pathname.split('/').filter(Boolean).at(-1)?.replaceAll('-',' ')??'Overview';
  return <div className="app-layout">
    <a className="skip-link" href="#main-content">Skip to content</a>
    {mobileOpen&&<button className="mobile-scrim" aria-label="Close navigation" onClick={()=>setMobileOpen(false)}/>}
    <aside className={`sidebar ${mobileOpen?'sidebar-open':''}`}>
      <div className="sidebar-brand"><Brand/></div>
      <div className="workspace-label">{t('workspace').toUpperCase()}</div>
      <nav aria-label="Main navigation" className="side-nav">{nav.map((item)=>{const Icon=item.icon;const key:LocaleKey=({'/app':'overview','/report':'reportIssue','/complaints':user?.role==='citizen'?'myReports':'reports','/nearby':'nearby','/admin/workers':'fieldWorkers','/admin/duplicates':'duplicateReview','/admin/analytics':'analytics','/admin/hotspots':'issueHotspots','/admin/sla':'responseTargets','/admin/routes':'routePlanning','/admin/predictive-maintenance':'predictiveMaintenance','/admin/privacy':'dataRequests','/admin/audit':'auditHistory'} as Record<string,LocaleKey>)[item.to]??'overview';return <NavLink key={item.to} end={item.end} to={item.to} className={({isActive})=>`side-link ${isActive?'side-link-active':''}`}><Icon size={18}/><span>{t(key)}</span></NavLink>;})}</nav>
      <div className="sidebar-divider"/>
      <nav aria-label="Account navigation" className="side-nav">
        <NavLink to="/notifications" className={({isActive})=>`side-link ${isActive?'side-link-active':''}`}><Bell size={18}/><span>{t('notifications')}</span>{unread>0&&<span className="nav-count">{unread>9?'9+':unread}</span>}</NavLink>
        <NavLink to="/profile" className={({isActive})=>`side-link ${isActive?'side-link-active':''}`}><Settings size={18}/><span>{t('accountSettings')}</span></NavLink>
      </nav>
      <div className="sidebar-spacer"/>
      <div className="sidebar-help"><div className="help-icon"><ShieldCheck size={18}/></div><div><strong>{t('immediateDanger')}</strong><p>CivicSignal does not replace emergency services.</p></div><NavLink to="/help">{t('helpGuide')}</NavLink></div>
      <div className="sidebar-user"><span className="avatar">{user?.fullName.split(/\s+/).map((part)=>part[0]).slice(0,2).join('').toUpperCase()}</span><div className="sidebar-user-copy"><strong>{user?.fullName}</strong><small>{user?.role.replace('_',' ')}</small></div><button className="icon-button logout-button" title={t('signOut')} aria-label={t('signOut')} onClick={async()=>{await logout();navigate('/login');}}><LogOut size={17}/></button></div>
    </aside>
    <div className="app-main-column">
      <header className="app-topbar"><button className="icon-button mobile-menu-button" aria-label={mobileOpen?'Close menu':'Open menu'} onClick={()=>setMobileOpen(!mobileOpen)}>{mobileOpen?<X size={20}/>:<Menu size={20}/>}</button><div className="breadcrumb"><span>{t('workspace')}</span><span className="breadcrumb-slash">/</span><strong>{pageName}</strong></div><div className="topbar-actions"><LanguageSelect/><button className="icon-button" onClick={toggle} aria-label={`Switch to ${theme==='light'?'dark':'light'} mode`}>{theme==='light'?<Moon size={18}/>:<Sun size={18}/>}</button><button className="icon-button notification-trigger" aria-label={t('notifications')} onClick={()=>navigate('/notifications')}><Bell size={18}/>{unread>0&&<i/>}</button><div className="account-menu-wrap"><button className="account-trigger" onClick={()=>setMenuOpen(!menuOpen)} aria-expanded={menuOpen}><span className="avatar avatar-small">{user?.fullName.split(/\s+/).map((part)=>part[0]).slice(0,2).join('').toUpperCase()}</span><ChevronDown size={15}/></button>{menuOpen&&<div className="account-menu"><div><strong>{user?.fullName}</strong><small>{user?.email}</small></div><NavLink to="/profile">{t('accountSettings')}</NavLink><button onClick={async()=>{await logout();navigate('/login');}}>{t('signOut')}</button></div>}</div></div></header>
      <main id="main-content" className="app-content"><Outlet/></main>
      <footer className="app-footer"><span>© {new Date().getFullYear()} CivicSignal</span><span>Public issue reporting and response coordination</span></footer>
    </div>
  </div>;
}
