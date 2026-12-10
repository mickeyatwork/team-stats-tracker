import { useState } from 'react';
import { Lock, AlertCircle, CheckCircle2, LogOut } from 'lucide-react';
import { supabase } from '../supabaseClient';

export default function ChangePasswordView({ email, onPasswordChanged, onSignOut }) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const { data, error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
        data: { must_change_password: false }
      });

      if (updateErr) throw updateErr;

      setSuccess('Password updated! Taking you to your team...');
      if (onPasswordChanged) {
        onPasswordChanged(data?.user || null);
      }
    } catch (err) {
      setError(err.message || 'Could not update password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-container" style={{ justifyContent: 'center' }}>
      <div className="view-container">
        <div className="card" style={{ padding: '2rem', maxWidth: '440px', margin: '0 auto', width: '100%' }}>
          <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
            <div
              style={{
                width: '3rem',
                height: '3rem',
                borderRadius: '50%',
                background: 'var(--color-primary-light, rgba(37, 99, 235, 0.12))',
                color: 'var(--color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 0.85rem auto'
              }}
            >
              <Lock size={22} />
            </div>
            <h1 className="title-md" style={{ margin: 0 }}>
              Set Your New Password
            </h1>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: '0.4rem' }}>
              You signed in to <strong>{email}</strong> with a temporary password. Please choose a personal password to continue.
            </p>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="input-group">
              <label className="label">New Password</label>
              <input
                type="password"
                className="input"
                placeholder="At least 6 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                required
                minLength={6}
              />
            </div>

            <div className="input-group">
              <label className="label">Confirm New Password</label>
              <input
                type="password"
                className="input"
                placeholder="Re-enter your new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
                minLength={6}
              />
            </div>

            {error && (
              <div className="alert alert-danger" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="alert alert-success" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                <span>{success}</span>
              </div>
            )}

            <button type="submit" disabled={loading} className="btn btn-primary" style={{ marginTop: '0.25rem' }}>
              {loading ? 'Updating Password...' : 'Save Password & Continue'}
            </button>
          </form>

          {onSignOut && (
            <div style={{ textAlign: 'center', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--color-border-light)' }}>
              <button
                type="button"
                onClick={onSignOut}
                className="btn btn-secondary flex-row gap-2"
                style={{ width: 'auto', margin: '0 auto', fontSize: '0.8rem', padding: '0.4rem 0.85rem' }}
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
