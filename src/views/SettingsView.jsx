import { useState, useEffect } from 'react';
import {
  LogOut,
  User,
  Lock,
  Mail,
  Check,
  Palette,
  Calendar,
  ShieldCheck,
  Smartphone,
  Download,
  Share
} from 'lucide-react';
import TopNav from '../components/TopNav';
import { supabase } from '../supabaseClient';
import { getDefaultMatchVariant, setDefaultMatchVariant, MATCH_VARIANTS } from '../utils/variantPreferences';
import { getDCSortMode, saveDCSortMode, subscribeToUserPreferences } from '../utils/userPreferences';
import { THEME_CONFIGS, getSavedTheme, applyTheme } from '../utils/themePreferences';
import { usePwaInstall } from '../utils/pwaInstall';
import { ROLE_LABELS } from '../utils/authRoles';

export default function SettingsView({
  session,
  currentUserProfile,
  teamInfo,
  allTeams = [],
  allClubs = [],
  setCurrentView,
  currentTheme,
  setCurrentTheme
}) {
  // Update Email Form
  const [newEmail, setNewEmail] = useState('');
  const [emailStatus, setEmailStatus] = useState({ loading: false, success: null, error: null });

  // Update Password Form
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState({ loading: false, success: null, error: null });

  // User Preferences
  const [defaultVariant, setDefaultVariant] = useState(getDefaultMatchVariant);
  const [defaultDCSortMode, setDefaultDCSortMode] = useState(getDCSortMode);
  const [activeTheme, setActiveTheme] = useState(() => currentTheme || getSavedTheme());
  const { canPromptInstall, isInstalled, isIos, triggerInstall } = usePwaInstall();

  useEffect(() => {
    if (currentTheme) {
      setActiveTheme(currentTheme);
    }
  }, [currentTheme]);

  useEffect(() => {
    return subscribeToUserPreferences(() => {
      setDefaultDCSortMode(getDCSortMode());
    });
  }, []);

  const handleThemeChange = (newTheme) => {
    setActiveTheme(newTheme);
    applyTheme(newTheme, true);
    if (setCurrentTheme) {
      setCurrentTheme(newTheme);
    }
  };

  const handleUpdateEmail = async (e) => {
    e.preventDefault();
    if (!newEmail) return;
    setEmailStatus({ loading: true, success: null, error: null });
    try {
      const { error } = await supabase.auth.updateUser({ email: newEmail });
      if (error) throw error;
      setEmailStatus({
        loading: false,
        success: 'Confirmation link sent to your new email address!',
        error: null
      });
      setNewEmail('');
    } catch (error) {
      setEmailStatus({ loading: false, success: null, error: error.message });
    }
  };

  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    if (!newPassword) return;
    if (newPassword !== confirmPassword) {
      setPasswordStatus({ loading: false, success: null, error: 'Passwords do not match.' });
      return;
    }
    setPasswordStatus({ loading: true, success: null, error: null });
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setPasswordStatus({ loading: false, success: 'Password updated successfully!', error: null });
      setNewPassword('');
      setConfirmPassword('');
    } catch (error) {
      setPasswordStatus({ loading: false, success: null, error: error.message });
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  const activeClub = allClubs.find((c) => c.id === teamInfo?.club_id);

  return (
    <div className="app-container app-view-settings">
      <TopNav
        title="Settings"
        onBack={() => setCurrentView('matches')}
        currentView="settings"
        setCurrentView={setCurrentView}
        teamInfo={teamInfo}
        allTeams={allTeams}
        allClubs={allClubs}
        currentUserProfile={currentUserProfile}
      />

      <div className="view-container">
        {/* App Appearance & Color Theme */}
        <div className="card">
          <div className="flex-between mb-2">
            <h2 className="title-md flex-row gap-2" style={{ margin: 0 }}>
              <Palette size={18} color="var(--color-primary)" /> App Appearance &amp; Color Theme
            </h2>
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
            Choose your preferred color theme. The entire interface updates immediately.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
            {Object.values(THEME_CONFIGS).map((theme) => {
              const isSelected = activeTheme === theme.id;
              return (
                <div
                  key={theme.id}
                  onClick={() => handleThemeChange(theme.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleThemeChange(theme.id);
                    }
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.85rem 1rem',
                    borderRadius: 'var(--radius-lg)',
                    border: '2px solid',
                    borderColor: isSelected ? 'var(--color-primary)' : 'var(--color-border)',
                    background: isSelected ? 'var(--color-primary-light)' : 'var(--color-bg-card)',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '50%',
                        background: `linear-gradient(135deg, ${theme.primaryColor} 0%, ${theme.darkColor} 100%)`,
                        boxShadow: '0 2px 4px rgba(0,0,0,0.15)',
                        border: '2px solid white',
                        flexShrink: 0
                      }}
                    />
                    <div>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: '0.95rem',
                          color: isSelected ? 'var(--color-primary-dark)' : 'var(--color-text-main)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem'
                        }}
                      >
                        {theme.name}
                        {isSelected && <Check size={14} color="var(--color-primary)" />}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                        {theme.description}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Default Match Format Preference */}
        <div className="card mt-4">
          <div className="flex-between mb-2">
            <h2 className="title-md flex-row gap-2" style={{ margin: 0 }}>
              <Calendar size={18} color="var(--color-primary)" /> Default Match Format
            </h2>
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
            Select the pre-selected match variant when scheduling new matches.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
            {Object.entries(MATCH_VARIANTS).map(([key, variant]) => {
              const isSelected = defaultVariant === key;
              return (
                <div
                  key={key}
                  onClick={() => {
                    setDefaultVariant(key);
                    setDefaultMatchVariant(key);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDefaultVariant(key);
                      setDefaultMatchVariant(key);
                    }
                  }}
                  style={{
                    padding: '0.85rem 1rem',
                    borderRadius: 'var(--radius-lg)',
                    border: '2px solid',
                    borderColor: isSelected ? 'var(--color-primary)' : 'var(--color-border)',
                    background: isSelected ? 'var(--color-primary-light)' : 'var(--color-bg-card)',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: '0.95rem',
                        color: isSelected ? 'var(--color-primary-dark)' : 'var(--color-text-main)'
                      }}
                    >
                      {variant.label}
                    </div>
                    {isSelected && <Check size={16} color="var(--color-primary)" />}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Default Defensive Contributions Order Preference */}
        <div className="card mt-4">
          <div className="flex-between mb-2">
            <h2 className="title-md flex-row gap-2" style={{ margin: 0 }}>
              <ShieldCheck size={18} color="#0891b2" /> Default Defensive Contributions Order
            </h2>
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
            Choose the default player order used each time you open the Record Defensive Contributions dialog.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
            {[
              { id: 'smart', label: 'Smart', desc: 'Pinned first, then by match & recent DC activity' },
              { id: 'alpha', label: 'A–Z', desc: 'Alphabetical order' },
              { id: 'position', label: 'Position', desc: 'Grouped by GK → DEF → MID → FW' }
            ].map((opt) => {
              const isSelected = defaultDCSortMode === opt.id;
              return (
                <div
                  key={opt.id}
                  onClick={() => {
                    setDefaultDCSortMode(opt.id);
                    saveDCSortMode(opt.id);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDefaultDCSortMode(opt.id);
                      saveDCSortMode(opt.id);
                    }
                  }}
                  style={{
                    padding: '0.85rem 1rem',
                    borderRadius: 'var(--radius-lg)',
                    border: '2px solid',
                    borderColor: isSelected ? 'var(--color-primary)' : 'var(--color-border)',
                    background: isSelected ? 'var(--color-primary-light)' : 'var(--color-bg-card)',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: '0.95rem',
                        color: isSelected ? 'var(--color-primary-dark)' : 'var(--color-text-main)'
                      }}
                    >
                      {opt.label}
                    </div>
                    {isSelected && <Check size={16} color="var(--color-primary)" />}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                    {opt.desc}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Change Email */}
        <div className="card mt-4">
          <h2 className="title-md flex-row gap-2 mb-2">
            <Mail size={18} /> Update Email Address
          </h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
            Current Email: <strong>{session?.user?.email}</strong>
          </p>
          <form onSubmit={handleUpdateEmail}>
            <div className="input-group">
              <label className="label">New Email Address</label>
              <input
                type="email"
                required
                className="input"
                placeholder="new-email@example.com"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
            </div>
            {emailStatus.error && <div className="alert alert-danger">{emailStatus.error}</div>}
            {emailStatus.success && <div className="alert alert-success">{emailStatus.success}</div>}
            <button type="submit" disabled={emailStatus.loading} className="btn btn-primary mt-2">
              {emailStatus.loading ? 'Updating...' : 'Send Confirmation Email'}
            </button>
          </form>
        </div>

        {/* Change Password */}
        <div className="card mt-4">
          <h2 className="title-md flex-row gap-2 mb-2">
            <Lock size={18} /> Update Password
          </h2>
          <form onSubmit={handleUpdatePassword}>
            <div className="input-group">
              <label className="label">New Password</label>
              <input
                type="password"
                required
                className="input"
                placeholder="••••••••"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div className="input-group">
              <label className="label">Confirm New Password</label>
              <input
                type="password"
                required
                className="input"
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            {passwordStatus.error && <div className="alert alert-danger">{passwordStatus.error}</div>}
            {passwordStatus.success && <div className="alert alert-success">{passwordStatus.success}</div>}
            <button type="submit" disabled={passwordStatus.loading} className="btn btn-primary mt-2">
              {passwordStatus.loading ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>

        {/* Install App (Add to Home Screen) */}
        <div className="card mt-4">
          <div className="flex-between mb-2" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2 className="title-md flex-row gap-2" style={{ margin: 0 }}>
              <Smartphone size={18} color="var(--color-primary)" /> Install App on Your Phone
            </h2>
            {isInstalled && (
              <span className="badge badge-blue" style={{ fontSize: '0.72rem' }}>
                <Check size={12} /> Installed
              </span>
            )}
          </div>
          {isInstalled ? (
            <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: 0 }}>
              Team Stats Tracker is running as an installed app with portrait lock and fullscreen matchday mode enabled.
            </p>
          ) : canPromptInstall ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
              <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: 0, flex: '1 1 220px' }}>
                Add Team Stats Tracker to your Home Screen for fullscreen matchday tracking, portrait orientation lock, and faster offline loading.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: 'auto', padding: '0.5rem 1rem', fontSize: '0.84rem' }}
                onClick={triggerInstall}
              >
                <Download size={15} /> Add to Home Screen
              </button>
            </div>
          ) : isIos ? (
            <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: 0, lineHeight: 1.5 }}>
              On iPhone/iPad: tap the <Share size={13} style={{ display: 'inline', verticalAlign: '-2px' }} /> <strong>Share</strong> button in Safari, then choose <strong>Add to Home Screen</strong> for fullscreen mode and portrait lock.
            </p>
          ) : (
            <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: 0, lineHeight: 1.5 }}>
              To install on your phone, open your browser menu (<strong>⋮</strong> in Chrome or <strong>Share</strong> in Safari) and tap <strong>Add to Home Screen</strong> / <strong>Install app</strong>.
            </p>
          )}
        </div>

        {/* Account Session & Sign Out */}
        <div className="card mt-4">
          <h2 className="title-md flex-row gap-2 mb-2">
            <User size={18} /> Account Session
          </h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
            Signed in as <strong>{session?.user?.email}</strong>
          </p>
          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
            Role: <span style={{ fontWeight: 600, color: 'var(--color-primary)' }}>{ROLE_LABELS[currentUserProfile?.role] || currentUserProfile?.role || 'Normal User'}</span>
            {activeClub && <span> • Club: <strong>{activeClub.name}</strong></span>}
          </div>
          <button onClick={handleSignOut} className="btn btn-secondary" style={{ color: 'var(--color-danger)' }}>
            <LogOut size={18} /> Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
