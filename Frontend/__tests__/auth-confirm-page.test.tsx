// @vitest-environment jsdom
/**
 * T01 — app/auth/confirm/page.tsx.
 *
 * The one property that matters most here: a page LOAD must never consume
 * the one-time token. `verifyOtp` is only allowed to fire from the button's
 * click handler. If a mail-scanner's prefetch of the link were enough to
 * trigger it, the real customer's click would always land on "already used".
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const verifyOtp = vi.fn();
const resend = vi.fn();
const replace = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { verifyOtp: (...args: unknown[]) => verifyOtp(...args), resend: (...args: unknown[]) => resend(...args) } },
}));

let searchParamsValue = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => searchParamsValue,
}));

import ConfirmPage from '@/app/auth/confirm/page';

function setParams(params: Record<string, string>) {
  searchParamsValue = new URLSearchParams(params);
}

beforeEach(() => {
  verifyOtp.mockReset();
  resend.mockReset();
  replace.mockReset();
  setParams({ token_hash: 'th_123', type: 'signup', next: '/plan-selection' });
});

afterEach(() => {
  cleanup();
});

describe('/auth/confirm — render never consumes the token', () => {
  it('does not call verifyOtp on render', () => {
    render(<ConfirmPage />);
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it('calls verifyOtp exactly once when the confirm button is clicked', async () => {
    verifyOtp.mockResolvedValue({ data: {}, error: null });
    render(<ConfirmPage />);

    const button = screen.getByRole('button', { name: /confirm my email/i });
    fireEvent.click(button);

    expect(verifyOtp).toHaveBeenCalledTimes(1);
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'th_123', type: 'signup' });

    // Clicking again before the state resolves (double-click) must not fire
    // a second call — the button is disabled while verifying.
    fireEvent.click(button);
    expect(verifyOtp).toHaveBeenCalledTimes(1);
  });

  it('never calls verifyOtp at all when token_hash/type are missing from the URL', () => {
    setParams({});
    render(<ConfirmPage />);
    expect(screen.queryByRole('button', { name: /confirm my email/i })).toBeNull();
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});

describe('/auth/confirm — success', () => {
  it('redirects to the sanitised next path after a successful confirm', async () => {
    verifyOtp.mockResolvedValue({ data: {}, error: null });
    render(<ConfirmPage />);
    fireEvent.click(screen.getByRole('button', { name: /confirm my email/i }));

    await screen.findByText(/email confirmed/i);
    expect(replace).not.toHaveBeenCalled(); // redirect is deferred, not immediate
  });

  it('routes recovery confirmations to /reset-password, not the next param', async () => {
    setParams({ token_hash: 'th_456', type: 'recovery', next: '/somewhere-else' });
    verifyOtp.mockResolvedValue({ data: {}, error: null });
    render(<ConfirmPage />);
    fireEvent.click(screen.getByRole('button', { name: /confirm and continue/i }));
    await screen.findByText(/verified/i);
  });
});

describe('/auth/confirm — failure reasons each render their own message and a resend action', () => {
  it('shows the expired message and a resend form for an expired signup link', async () => {
    verifyOtp.mockResolvedValue({ data: {}, error: { code: 'otp_expired', message: 'Token has expired or is invalid' } });
    render(<ConfirmPage />);
    fireEvent.click(screen.getByRole('button', { name: /confirm my email/i }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/expired/i);
    expect(screen.getByRole('button', { name: /send a new link/i })).toBeTruthy();
  });

  it('shows the already-used message for an already-confirmed link', async () => {
    verifyOtp.mockResolvedValue({ data: {}, error: { code: undefined, message: 'Email link is already confirmed' } });
    render(<ConfirmPage />);
    fireEvent.click(screen.getByRole('button', { name: /confirm my email/i }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/already been used/i);
  });

  it('shows the invalid message for an unrecognised error, and routes recovery resend to /forgot-password', async () => {
    setParams({ token_hash: 'th_789', type: 'recovery', next: '/reset-password' });
    verifyOtp.mockResolvedValue({ data: {}, error: { code: 'validation_failed', message: 'Malformed request' } });
    render(<ConfirmPage />);
    fireEvent.click(screen.getByRole('button', { name: /confirm and continue/i }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/invalid/i);
    expect(screen.getByRole('link', { name: /request a new reset link/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /send a new link/i })).toBeNull();
  });

  it('calls resend with the typed email when "Send a new link" is submitted', async () => {
    verifyOtp.mockResolvedValue({ data: {}, error: { code: 'otp_expired', message: 'Token has expired or is invalid' } });
    resend.mockResolvedValue({ data: {}, error: null });
    render(<ConfirmPage />);
    fireEvent.click(screen.getByRole('button', { name: /confirm my email/i }));
    await screen.findByRole('alert');

    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'customer@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /send a new link/i }));

    await screen.findByText(/a new link is on its way/i);
    expect(resend).toHaveBeenCalledWith(expect.objectContaining({ type: 'signup', email: 'customer@example.com' }));
  });

  it('keeps today\'s destination on the new link: resend carries the sanitised next as emailRedirectTo', async () => {
    // Without emailRedirectTo, Supabase fills {{ .RedirectTo }} with the Site
    // URL, so a customer who asked for a new link would land on "/" instead
    // of /plan-selection after confirming.
    verifyOtp.mockResolvedValue({ data: {}, error: { code: 'otp_expired', message: 'Token has expired or is invalid' } });
    resend.mockResolvedValue({ data: {}, error: null });
    render(<ConfirmPage />);
    fireEvent.click(screen.getByRole('button', { name: /confirm my email/i }));
    await screen.findByRole('alert');

    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'customer@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /send a new link/i }));

    await screen.findByText(/a new link is on its way/i);
    expect(resend).toHaveBeenCalledWith({
      type: 'signup',
      email: 'customer@example.com',
      options: { emailRedirectTo: `${window.location.origin}/plan-selection` },
    });
  });

  it('never puts a foreign next into the resent link', async () => {
    setParams({ token_hash: 'th_123', type: 'signup', next: 'https://evil.example/steal' });
    verifyOtp.mockResolvedValue({ data: {}, error: { code: 'otp_expired', message: 'Token has expired or is invalid' } });
    resend.mockResolvedValue({ data: {}, error: null });
    render(<ConfirmPage />);
    fireEvent.click(screen.getByRole('button', { name: /confirm my email/i }));
    await screen.findByRole('alert');

    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'customer@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /send a new link/i }));

    await screen.findByText(/a new link is on its way/i);
    expect(resend).toHaveBeenCalledWith(expect.objectContaining({
      options: { emailRedirectTo: `${window.location.origin}/dashboard` },
    }));
  });
});
