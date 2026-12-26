import { useState } from 'react';
import { ArrowRight, Menu, Moon, Sun, X } from 'lucide-react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { useTheme } from '../theme';
import { Brand } from './Brand';
import { LanguageSelect } from './LanguageSelect';
import { useLocale } from '../locale';

export function PublicLayout() {
  const { user } = useAuth();
  const {t}=useLocale();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const [mobile, setMobile] = useState(false);
  const [notice, setNotice] = useState(() => localStorage.getItem('civicsignal-notice') === 'dismissed');

  return <div className="public-layout">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="public-header"><div className="public-header-inner">
      <Brand/>
      <button className="icon-button mobile-public-toggle" aria-label={mobile ? 'Close navigation' : 'Open navigation'} aria-expanded={mobile} onClick={() => setMobile(!mobile)}>{mobile ? <X size={19}/> : <Menu size={19}/>}</button>
      <nav className={`public-nav ${mobile ? 'public-nav-open' : ''}`} aria-label="Public navigation">
        <a href="/#how-it-works">How it works</a>
        <a href="/#responsible-ai">Responsible AI</a>
        <Link to="/transparency">{t('transparency')}</Link>
        <Link to="/privacy">{t('privacy')}</Link>
        <LanguageSelect/>
        <button className="icon-button" onClick={toggle} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}>{theme === 'light' ? <Moon size={18}/> : <Sun size={18}/>}</button>
        {user ? <button className="button button-primary button-small" onClick={() => navigate('/app')}>{t('openWorkspace')} <ArrowRight size={15}/></button> : <>
          <Link className="public-login" to="/login">{t('signIn')}</Link>
          <Link className="button button-primary button-small" to="/register">{t('createAccount')} <ArrowRight size={15}/></Link>
        </>}
      </nav>
    </div></header>
    <main id="main-content"><Outlet/></main>
    <footer className="public-footer">
      <div><Brand/><p>Clear reports. Coordinated response. Better maintained public spaces.</p></div>
      <div className="footer-links">
        <a href="/#how-it-works">How it works</a>
        <Link to="/transparency">Public transparency</Link>
        <Link to="/faq">Frequently asked questions</Link>
        <Link to="/privacy">Privacy notice</Link>
        <Link to="/terms">Terms of use</Link>
        <Link to="/accessibility">Accessibility</Link>
        <Link to="/help">Help</Link>
      </div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} CivicSignal</span><span>OpenStreetMap data © OpenStreetMap contributors</span></div>
    </footer>
    {!notice && <div className="cookie-notice" role="region" aria-label="Storage notice">
      <div><strong>Essential storage only</strong><p>CivicSignal uses secure sign-in cookies and remembers your theme. No advertising or marketing trackers are installed. <Link to="/cookies">Learn more</Link></p></div>
      <button className="button button-primary button-small" onClick={() => { localStorage.setItem('civicsignal-notice', 'dismissed'); setNotice(true); }}>Got it</button>
    </div>}
  </div>;
}
