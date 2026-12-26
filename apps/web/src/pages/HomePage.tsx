import { Activity, ArrowDown, ArrowRight, Check, ClipboardCheck, Compass, FilePlus2, Lock, MapPinned, ShieldCheck, Sparkles, UsersRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';

export function HomePage(){
  const {user}=useAuth();
  return <>
    <section className="hero-bento-wrap">
      <div className="hero-bento">
        <div className="hero-main-card">
          <div>
            <div className="eyebrow hero-eyebrow"><span className="eyebrow-dot"/>CIVIC ISSUES, CLEARLY REPORTED</div>
            <h1>Make public issues<br/><em>easier to act on.</em></h1>
            <p className="hero-copy">Report a problem in your neighbourhood, add its location and photos, then follow the municipal response from review through repair.</p>
            <div className="hero-actions">
              <Link className="button button-primary" to={user?'/report':'/register'}>{user?'Report an issue':'Start a report'} <ArrowRight size={17}/></Link>
              <a className="button button-secondary" href="#how-it-works">See how it works <ArrowDown size={16}/></a>
            </div>
          </div>
          <div className="hero-trust">
            <span className="hero-trust-item"><ShieldCheck size={16}/>Human-reviewed municipal decisions</span>
            <span className="hero-trust-item"><Lock size={15}/>Private account details</span>
            <span className="hero-trust-item"><MapPinned size={15}/>PostGIS location routing</span>
          </div>
        </div>

        <div className="hero-bento-side" aria-label="CivicSignal workflow preview">
          <div className="bento-stat-tile">
            <div className="bento-stat-head"><span>Location Pin</span><span className="bento-stat-icon"><MapPinned size={16}/></span></div>
            <strong>GPS + Map</strong>
            <span className="bento-pill bento-pill-blue"><Check size={12}/> Pin verified</span>
          </div>
          <div className="bento-stat-tile">
            <div className="bento-stat-head"><span>AI Triage</span><span className="bento-stat-icon"><Sparkles size={16}/></span></div>
            <strong>8 Categories</strong>
            <span className="bento-pill bento-pill-green"><Check size={12}/> Human confirmed</span>
          </div>
          <div className="bento-gradient-tile">
            <div>
              <small>LIVE RESPONSE COORDINATION</small>
              <strong>From report to verified repair</strong>
              <p>Real-time status tracking, SLA targets &amp; before/after evidence.</p>
            </div>
            <div className="bento-pulse-bars" aria-hidden="true">
              <span style={{height:'45%'}}/>
              <span style={{height:'70%'}}/>
              <span className="active" style={{height:'100%'}}/>
              <span style={{height:'60%'}}/>
              <span style={{height:'80%'}}/>
            </div>
          </div>
          <div className="bento-timeline-tile">
            <div className="bento-timeline-row">
              <span className="bento-stat-icon"><ClipboardCheck size={16}/></span>
              <div><strong>Response timeline</strong><small>Review · assignment · repair</small></div>
              <span className="bento-pill bento-pill-blue">Tracked</span>
            </div>
            <div className="bento-timeline-row">
              <span className="bento-stat-icon"><Activity size={16}/></span>
              <div><strong>Public transparency</strong><small>1 km grid aggregates &amp; SLA status</small></div>
              <span className="bento-pill bento-pill-green">Open data</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section id="how-it-works" className="content-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">A PRACTICAL REPORTING FLOW</span>
          <h2>One clear path from problem to follow-up.</h2>
        </div>
        <p>CivicSignal keeps the report, its location and municipal actions connected so each person can see what happens next.</p>
      </div>
      <div className="steps-grid">
        <article className="step-card">
          <span className="step-number">01</span>
          <div className="step-icon"><FilePlus2 size={21}/></div>
          <h3>Describe the issue</h3>
          <p>Add a short description, a photo and a map location. AI can suggest a category for you to confirm.</p>
        </article>
        <article className="step-card">
          <span className="step-number">02</span>
          <div className="step-icon"><Compass size={21}/></div>
          <h3>Route it with context</h3>
          <p>Nearby reports and a transparent priority breakdown help staff review the issue and find the right team.</p>
        </article>
        <article className="step-card">
          <span className="step-number">03</span>
          <div className="step-icon"><UsersRound size={21}/></div>
          <h3>Follow the response</h3>
          <p>See review, assignment, field updates and completion evidence in one complaint timeline.</p>
        </article>
      </div>
    </section>

    <section id="responsible-ai" className="responsibility-bento">
      <div className="responsibility-lead">
        <div>
          <span className="eyebrow">DECISION SUPPORT, WITH EXPLANATIONS</span>
          <h2>AI can help organize reports.<br/>People stay accountable.</h2>
          <p>Text embeddings suggest a category and compare nearby descriptions. Image processing checks photo quality and visual similarity. These signals are shown with their limits; they do not determine municipal action or replace emergency services.</p>
        </div>
        <span className="responsibility-badge"><ShieldCheck size={16}/>Human decisions remain primary</span>
      </div>
      <div className="responsibility-cards">
        <article className="responsibility-item-card">
          <span className="responsibility-item-icon"><Check size={18}/></span>
          <div>
            <strong>Administrator-confirmed routing</strong>
            <p>Municipal staff review and confirm duplicate links and category corrections before any action is finalized.</p>
          </div>
        </article>
        <article className="responsibility-item-card">
          <span className="responsibility-item-icon"><Activity size={18}/></span>
          <div>
            <strong>Explainable priority breakdowns</strong>
            <p>Priority scores expose their contributing factors clearly instead of hiding behind opaque black-box ratings.</p>
          </div>
        </article>
        <article className="responsibility-item-card">
          <span className="responsibility-item-icon"><Lock size={18}/></span>
          <div>
            <strong>Privacy-first photo handling</strong>
            <p>Uploaded photographs are re-encoded to strip embedded camera EXIF metadata and protect reporter privacy.</p>
          </div>
        </article>
      </div>
    </section>

    <section className="closing-cta-wrap">
      <div className="closing-cta">
        <div>
          <span className="eyebrow">READY TO TAKE THE NEXT STEP?</span>
          <h2>Help the right team see the issue clearly.</h2>
        </div>
        <Link className="button button-light" to={user?'/report':'/register'}>{user?'Open a report':'Create a citizen account'} <ArrowRight size={17}/></Link>
      </div>
    </section>
  </>;
}
