import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import { ThemeProvider } from './theme';
import { ToastProvider } from './components/Toast';
import { AppShell } from './components/AppShell';
import { PublicLayout } from './components/PublicLayout';
import { WorkspaceLoading } from './components/WorkspaceLoading';
import type { Role } from './api';

const LoginPage=lazy(()=>import('./pages/AuthPages').then((module)=>({default:module.LoginPage})));
const RegisterPage=lazy(()=>import('./pages/AuthPages').then((module)=>({default:module.RegisterPage})));
const ForgotPasswordPage=lazy(()=>import('./pages/AuthPages').then((module)=>({default:module.ForgotPasswordPage})));
const ResetPasswordPage=lazy(()=>import('./pages/AuthPages').then((module)=>({default:module.ResetPasswordPage})));
const HomePage=lazy(()=>import('./pages/HomePage').then((module)=>({default:module.HomePage})));
const DashboardPage=lazy(()=>import('./pages/WorkspacePages').then((module)=>({default:module.DashboardPage})));
const ComplaintListPage=lazy(()=>import('./pages/WorkspacePages').then((module)=>({default:module.ComplaintListPage})));
const NearbyPage=lazy(()=>import('./pages/WorkspacePages').then((module)=>({default:module.NearbyPage})));
const ReportPage=lazy(()=>import('./pages/WorkspacePages').then((module)=>({default:module.ReportPage})));
const ComplaintDetailPage=lazy(()=>import('./pages/ComplaintDetailPage').then((module)=>({default:module.ComplaintDetailPage})));
const AnalyticsPage=lazy(()=>import('./pages/AdminPages').then((module)=>({default:module.AnalyticsPage})));
const DuplicateReviewPage=lazy(()=>import('./pages/AdminPages').then((module)=>({default:module.DuplicateReviewPage})));
const WorkersPage=lazy(()=>import('./pages/AdminPages').then((module)=>({default:module.WorkersPage})));
const PrivacyRequestsPage=lazy(()=>import('./pages/AdminPages').then((module)=>({default:module.PrivacyRequestsPage})));
const AuditLogPage=lazy(()=>import('./pages/AdminPages').then((module)=>({default:module.AuditLogPage})));
const NotificationsPage=lazy(()=>import('./pages/AccountPages').then((module)=>({default:module.NotificationsPage})));
const ProfilePage=lazy(()=>import('./pages/AccountPages').then((module)=>({default:module.ProfilePage})));
const AccessDeniedPage=lazy(()=>import('./pages/InfoPages').then((module)=>({default:module.AccessDeniedPage})));
const FaqPage=lazy(()=>import('./pages/InfoPages').then((module)=>({default:module.FaqPage})));
const InfoPage=lazy(()=>import('./pages/InfoPages').then((module)=>({default:module.InfoPage})));
const NotFoundPage=lazy(()=>import('./pages/InfoPages').then((module)=>({default:module.NotFoundPage})));

function ProtectedLayout(){const {user,loading}=useAuth();if(loading)return <WorkspaceLoading label="Restoring your secure session"/>;if(!user)return <Navigate to="/login" replace/>;return <Outlet/>;}
function RoleGate({roles,children}:{roles:Role[];children:ReactNode}){const {user}=useAuth();if(!user||!roles.includes(user.role))return <AccessDeniedPage/>;return children;}

export default function App(){
  return <BrowserRouter><ThemeProvider><ToastProvider><AuthProvider><Suspense fallback={<WorkspaceLoading label="Loading CivicSignal"/>}><Routes>
    <Route element={<PublicLayout/>}>
      <Route index element={<HomePage/>}/>
      <Route path="about" element={<InfoPage page="about"/>}/>
      <Route path="help" element={<InfoPage page="help"/>}/>
      <Route path="faq" element={<FaqPage/>}/>
      <Route path="privacy" element={<InfoPage page="privacy"/>}/>
      <Route path="terms" element={<InfoPage page="terms"/>}/>
      <Route path="cookies" element={<InfoPage page="cookies"/>}/>
      <Route path="accessibility" element={<InfoPage page="accessibility"/>}/>
      <Route path="login" element={<LoginPage/>}/>
      <Route path="register" element={<RegisterPage/>}/>
      <Route path="forgot-password" element={<ForgotPasswordPage/>}/>
      <Route path="reset-password" element={<ResetPasswordPage/>}/>
    </Route>
    <Route element={<ProtectedLayout/>}>
      <Route element={<AppShell/>}>
        <Route path="app" element={<DashboardPage/>}/>
        <Route path="report" element={<RoleGate roles={['citizen']}><ReportPage/></RoleGate>}/>
        <Route path="nearby" element={<RoleGate roles={['citizen']}><NearbyPage/></RoleGate>}/>
        <Route path="complaints" element={<ComplaintListPage/>}/>
        <Route path="complaints/:id" element={<ComplaintDetailPage/>}/>
        <Route path="notifications" element={<NotificationsPage/>}/>
        <Route path="profile" element={<ProfilePage/>}/>
        <Route path="admin/workers" element={<RoleGate roles={['administrator']}><WorkersPage/></RoleGate>}/>
        <Route path="admin/duplicates" element={<RoleGate roles={['administrator']}><DuplicateReviewPage/></RoleGate>}/>
        <Route path="admin/analytics" element={<RoleGate roles={['administrator']}><AnalyticsPage/></RoleGate>}/>
        <Route path="admin/privacy" element={<RoleGate roles={['administrator']}><PrivacyRequestsPage/></RoleGate>}/>
        <Route path="admin/audit" element={<RoleGate roles={['administrator']}><AuditLogPage/></RoleGate>}/>
      </Route>
    </Route>
    <Route path="*" element={<NotFoundPage/>}/>
  </Routes></Suspense></AuthProvider></ToastProvider></ThemeProvider></BrowserRouter>;
}
