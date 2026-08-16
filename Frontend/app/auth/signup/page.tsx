'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
    });

    setLoading(false);

    if (signUpError) {
      setError(signUpError.message);
      return;
    }

    // Supabase project settings determine whether a session is returned
    // immediately (email confirmation OFF) or whether the user must
    // confirm their email first (session is null, user exists but is
    // unconfirmed). Handle both honestly instead of assuming one.
    if (data.session) {
      router.push('/dashboard');
      router.refresh();
      return;
    }

    setCheckEmail(true);
  }

  if (checkEmail) {
    return (
      <div style={wrapperStyle}>
        <div style={cardStyle}>
          <h1 style={{ fontSize: 22, marginBottom: 12 }}>Check your email</h1>
          <p style={{ fontSize: 14, color: '#9a9aa5', lineHeight: 1.5 }}>
            We sent a confirmation link to <strong>{email}</strong>. Click it to
            activate your account, then log in.
          </p>
          <a
            href="/auth/login"
            style={{ display: 'inline-block', marginTop: 20, color: '#a29bfe', fontSize: 14 }}
          >
            Back to login
          </a>
        </div>
      </div>
    );
  }

  return (
    <div style={wrapperStyle}>
      <form onSubmit={handleSubmit} style={cardStyle}>
        <h1 style={{ fontSize: 22, marginBottom: 24 }}>Create an account</h1>

        <label style={{ display: 'block', fontSize: 13, marginBottom: 6 }}>Email</label>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={inputStyle}
        />

        <label style={{ display: 'block', fontSize: 13, margin: '16px 0 6px' }}>Password</label>
        <input
          type="password"
          required
          minLength={6}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={inputStyle}
        />

        {error && (
          <p style={{ color: '#ff6b6b', fontSize: 13, marginTop: 12 }}>{error}</p>
        )}

        <button
          type="submit"
          disabled={loading}
          style={{
            marginTop: 24,
            width: '100%',
            padding: '12px 0',
            borderRadius: 8,
            border: 'none',
            background: loading ? '#4a4a5a' : '#6c5ce7',
            color: '#fff',
            fontSize: 15,
            cursor: loading ? 'not-allowed' : 'pointer',
          }}
        >
          {loading ? 'Creating account...' : 'Sign up'}
        </button>

        <p style={{ fontSize: 13, marginTop: 20, textAlign: 'center', color: '#9a9aa5' }}>
          Already have an account?{' '}
          <a href="/auth/login" style={{ color: '#a29bfe' }}>
            Log in
          </a>
        </p>
      </form>
    </div>
  );
}

const wrapperStyle: React.CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: '#0a0a0f',
  color: '#fff',
  fontFamily: 'system-ui, sans-serif',
};

const cardStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: 380,
  padding: 32,
  borderRadius: 12,
  background: '#14141c',
  border: '1px solid #2a2a35',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 8,
  border: '1px solid #2a2a35',
  background: '#0a0a0f',
  color: '#fff',
  fontSize: 14,
  outline: 'none',
};
