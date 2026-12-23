import React, { useState } from 'react';
import { ArrowLeft, Shield } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import type { AuthUser } from '../shared/types.ts';
import { Button, FieldLabel, Input, Panel } from './ui/Primitives.tsx';

interface AuthViewProps {
  onSuccess: (user: AuthUser) => void;
  onBack: () => void;
}

export function AuthView({ onSuccess, onBack }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login'
          ? { email, password }
          : { email, displayName, password };

      const res = await apiRequest<{ token: string; user: AuthUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setAuthToken(res.token);
      toast.success(mode === 'login' ? 'Signed in successfully.' : 'Account created and signed in.');
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0D0608] flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-[#B89AA3] hover:text-[#F8ECEF] transition-colors mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to ScamShield
        </button>

        <Panel className="p-7">
          <div className="flex items-center gap-2.5 mb-2">
            <Shield className="w-5 h-5 text-rose-400" />
            <span className="font-display font-bold text-lg text-[#F8ECEF]">ScamShield</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-[#F8ECEF] mb-1">
            {mode === 'login' ? 'Sign in to your account' : 'Create your account'}
          </h1>
          <p className="text-sm text-[#B89AA3] mb-6">
            {mode === 'login'
              ? 'File community reports, track analysis history, and manage incident checklists.'
              : 'Your email is kept private and never published in community search results.'}
          </p>

          <div className="flex items-center gap-1 p-1 bg-[#14080C] border border-[#381822] rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors ${
                mode === 'login'
                  ? 'bg-[#261118] text-[#F8ECEF]'
                  : 'text-[#B89AA3] hover:text-[#F8ECEF]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors ${
                mode === 'register'
                  ? 'bg-[#261118] text-[#F8ECEF]'
                  : 'text-[#B89AA3] hover:text-[#F8ECEF]'
              }`}
            >
              Register
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <FieldLabel htmlFor="auth-name">Display name</FieldLabel>
                <Input
                  id="auth-name"
                  required
                  minLength={2}
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your name"
                  autoComplete="name"
                />
              </div>
            )}

            <div>
              <FieldLabel htmlFor="auth-email">Email address</FieldLabel>
              <Input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>

            <div>
              <FieldLabel htmlFor="auth-password" hint={mode === 'register' ? 'Min 8 characters' : undefined}>
                Password
              </FieldLabel>
              <Input
                id="auth-password"
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </div>

            {error && (
              <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-sm text-red-300">
                {error}
              </div>
            )}

            <Button type="submit" disabled={loading} className="w-full" size="lg">
              {loading
                ? 'Please wait…'
                : mode === 'login'
                  ? 'Sign in'
                  : 'Create account'}
            </Button>
          </form>

          <p className="text-xs text-[#8E6E78] mt-5 leading-relaxed">
            Sessions use short-lived server-verified tokens held in memory only—nothing is saved to browser localStorage.
          </p>
        </Panel>
      </div>
    </div>
  );
}
