import React, { useState } from 'react';
import {
  BarChart3,
  FilePlus2,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { AdminModerationView } from './components/AdminModerationView.tsx';
import { AnalyzerView } from './components/AnalyzerView.tsx';
import { AuthView } from './components/AuthView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { IncidentResponseView } from './components/IncidentResponseView.tsx';
import { IntelligenceView } from './components/IntelligenceView.tsx';
import { LandingView } from './components/LandingView.tsx';
import { NetworkGraphView } from './components/NetworkGraphView.tsx';
import { ProfilePrivacyView } from './components/ProfilePrivacyView.tsx';
import { ReportView } from './components/ReportView.tsx';
import { SearchIntelView } from './components/SearchIntelView.tsx';
import { CrimsonAmbientCanvas } from './components/three/CrimsonAmbientCanvas.tsx';
import { Button } from './components/ui/Primitives.tsx';
import { setAuthToken } from './lib/api.ts';
import type {
  AuthUser,
  DatasetScope,
  ExtractedIdentifier,
  IncidentScenarioId,
  SubmissionChannel,
} from './shared/types.ts';

type ViewId =
  | 'landing'
  | 'auth'
  | 'dashboard'
  | 'analyzer'
  | 'report'
  | 'search'
  | 'intelligence'
  | 'network'
  | 'incidents'
  | 'admin'
  | 'profile';

const NAV_ITEMS: Array<{ id: ViewId; label: string; icon: React.ReactNode; adminOnly?: boolean }> = [
  { id: 'dashboard', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'analyzer', label: 'AI Analyzer', icon: <Sparkles className="w-4 h-4" /> },
  { id: 'report', label: 'Report Scam', icon: <FilePlus2 className="w-4 h-4" /> },
  { id: 'search', label: 'Identifier Search', icon: <Search className="w-4 h-4" /> },
  { id: 'intelligence', label: 'Intelligence', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'network', label: 'Network Graph', icon: <Network className="w-4 h-4" /> },
  { id: 'incidents', label: 'Incident Guide', icon: <Wrench className="w-4 h-4" /> },
  { id: 'admin', label: 'Moderation', icon: <ShieldCheck className="w-4 h-4" />, adminOnly: true },
  { id: 'profile', label: 'Profile & Privacy', icon: <User className="w-4 h-4" /> },
];

export default function App() {
  const [view, setView] = useState<ViewId>('landing');
  const [scope, setScope] = useState<DatasetScope>('demo');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Cross-view handoff state
  const [searchQuery, setSearchQuery] = useState('');
  const [incidentScenario, setIncidentScenario] = useState<IncidentScenarioId>('upi_payment');
  const [reportPrefill, setReportPrefill] = useState<{
    channel?: SubmissionChannel;
    category?: string;
    description?: string;
    identifiers?: ExtractedIdentifier[];
  } | null>(null);

  const navigate = (nextView: string, payload?: { query?: string; scope?: DatasetScope }) => {
    if (payload?.scope) setScope(payload.scope);
    if (payload?.query) setSearchQuery(payload.query);
    setView(nextView as ViewId);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setView('landing');
    toast.success('Signed out.');
  };

  const toaster = (
    <Toaster
      theme="dark"
      position="bottom-right"
      toastOptions={{
        style: {
          background: '#1B0C11',
          border: '1px solid #4A202E',
          color: '#F8ECEF',
        },
      }}
    />
  );

  if (view === 'landing') {
    return (
      <>
        {toaster}
        <LandingView
          isSignedIn={Boolean(user)}
          onEnterWorkspace={(v, s) => navigate(v, { scope: s })}
          onOpenAuth={() => setView('auth')}
        />
      </>
    );
  }

  if (view === 'auth') {
    return (
      <>
        {toaster}
        <AuthView
          onSuccess={(u) => {
            setUser(u);
            setView('dashboard');
          }}
          onBack={() => setView(user ? 'dashboard' : 'landing')}
        />
      </>
    );
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.adminOnly || user?.role === 'moderator' || user?.role === 'admin',
  );
  const activeNavLabel = NAV_ITEMS.find((i) => i.id === view)?.label || 'Workspace';

  return (
    <div className="relative min-h-screen bg-[#0D0608] text-[#F8ECEF] flex">
      <CrimsonAmbientCanvas />
      {toaster}

      {/* Desktop Sidebar */}
      <aside className="relative z-20 hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-[#381822] bg-[#12070A]/95">
        <div className="h-16 px-5 border-b border-[#381822] flex items-center justify-between">
          <button
            onClick={() => setView('landing')}
            className="inline-flex items-center gap-2 font-display font-bold text-lg tracking-tight text-[#F8ECEF]"
          >
            <Shield className="w-5 h-5 text-rose-500" />
            ScamShield
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => (
            <button
              key={item.id}
              onClick={() => navigate(item.id)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                view === item.id
                  ? 'bg-rose-600/18 text-rose-400 border border-rose-500/35'
                  : 'text-[#B89AA3] hover:text-[#F8ECEF] hover:bg-[#1B0C11] border border-transparent'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-[#381822] space-y-3">
          {user ? (
            <>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#F8ECEF] truncate">{user.displayName}</p>
                <p className="text-[11px] text-[#8E6E78] truncate font-mono">
                  {user.email} · {user.role}
                </p>
              </div>
              <Button variant="ghost" size="sm" className="w-full justify-start" onClick={handleSignOut}>
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </Button>
            </>
          ) : (
            <Button size="sm" className="w-full" onClick={() => setView('auth')}>
              Sign in / Register
            </Button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-[#12070A] border-r border-[#381822] flex flex-col z-10">
            <div className="h-16 px-5 border-b border-[#381822] flex items-center justify-between">
              <button
                onClick={() => navigate('landing')}
                className="inline-flex items-center gap-2 font-display font-bold text-lg text-[#F8ECEF]"
              >
                <Shield className="w-5 h-5 text-rose-500" />
                ScamShield
              </button>
              <button
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="text-[#B89AA3] hover:text-[#F8ECEF]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {visibleNav.map((item) => (
                <button
                  key={item.id}
                  onClick={() => navigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium ${
                    view === item.id
                      ? 'bg-rose-600/18 text-rose-400'
                      : 'text-[#B89AA3] hover:text-[#F8ECEF]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
            <div className="p-4 border-t border-[#381822]">
              {user ? (
                <Button variant="ghost" size="sm" className="w-full" onClick={handleSignOut}>
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </Button>
              ) : (
                <Button size="sm" className="w-full" onClick={() => navigate('auth')}>
                  Sign in
                </Button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-8 border-b border-[#381822] bg-[#0D0608]/92 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 text-[#B89AA3] hover:text-[#F8ECEF]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm text-[#8E6E78] hidden sm:inline">ScamShield /</span>
            <span className="text-sm font-semibold text-[#F8ECEF] truncate">{activeNavLabel}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Live vs Isolated Demo Environment Segmented Switch */}
            <div
              className="inline-flex items-center p-1 rounded-lg bg-[#16090D] border border-[#381822]"
              role="group"
              aria-label="Dataset environment"
            >
              <button
                type="button"
                onClick={() => setScope('live')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  scope === 'live'
                    ? 'bg-[#261118] text-[#F8ECEF]'
                    : 'text-[#8E6E78] hover:text-[#E5CDD4]'
                }`}
              >
                Live
              </button>
              <button
                type="button"
                onClick={() => setScope('demo')}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  scope === 'demo'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'text-[#8E6E78] hover:text-[#E5CDD4]'
                }`}
              >
                <FlaskConical className="w-3 h-3" />
                Demo
              </button>
            </div>
          </div>
        </header>

        <main key={view} className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto animate-rise-3d">
          {view === 'dashboard' && (
            <DashboardView
              scope={scope}
              onScopeChange={setScope}
              onNavigate={(v, payload) => navigate(v, payload)}
            />
          )}
          {view === 'analyzer' && (
            <AnalyzerView
              onSearchIdentifier={(q) => {
                setSearchQuery(q);
                setView('search');
              }}
              onStartIncident={(s) => {
                setIncidentScenario(s);
                setView('incidents');
              }}
              onPrefillReport={(data) => {
                setReportPrefill(data);
                setView('report');
              }}
            />
          )}
          {view === 'report' && (
            <ReportView
              scope={scope}
              onScopeChange={setScope}
              isSignedIn={Boolean(user)}
              onRequireAuth={() => setView('auth')}
              prefill={reportPrefill}
              onClearPrefill={() => setReportPrefill(null)}
              onNavigate={(v, payload) => navigate(v, payload)}
            />
          )}
          {view === 'search' && (
            <SearchIntelView
              scope={scope}
              onScopeChange={setScope}
              initialQuery={searchQuery}
              isSignedIn={Boolean(user)}
              onRequireAuth={() => setView('auth')}
            />
          )}
          {view === 'intelligence' && (
            <IntelligenceView
              scope={scope}
              onScopeChange={setScope}
              onInspectIdentifier={(q) => {
                setSearchQuery(q);
                setView('search');
              }}
            />
          )}
          {view === 'network' && (
            <NetworkGraphView
              scope={scope}
              onScopeChange={setScope}
              onSearchIdentifier={(q) => {
                setSearchQuery(q);
                setView('search');
              }}
            />
          )}
          {view === 'incidents' && (
            <IncidentResponseView
              initialScenario={incidentScenario}
              isSignedIn={Boolean(user)}
              onRequireAuth={() => setView('auth')}
            />
          )}
          {view === 'admin' && <AdminModerationView currentUser={user} />}
          {view === 'profile' && (
            <ProfilePrivacyView
              user={user}
              onUserUpdate={setUser}
              onRequireAuth={() => setView('auth')}
              onSearchAgain={(q) => {
                setSearchQuery(q);
                setView('search');
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
}
