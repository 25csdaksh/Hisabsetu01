import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { OTP_RESEND_COOLDOWN_SECONDS } from '@hisabsetu/constants';
import { verifyEmailSchema } from '@hisabsetu/validation';
import type { z } from 'zod';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { authApi } from '@/services/authApi';

type VerifyFormValues = z.infer<typeof verifyEmailSchema>;

export function VerifyEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const prefilledEmail = (location.state as { email?: string } | null)?.email ?? '';

  const [serverError, setServerError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<VerifyFormValues>({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: { email: prefilledEmail, otp: '' },
  });

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const onSubmit = async (values: VerifyFormValues) => {
    setServerError(null);
    setStatusMessage(null);
    try {
      await authApi.verifyEmail(values);
      setStatusMessage('Email verified! Redirecting to sign in...');
      navigate('/login', { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Verification failed');
    }
  };

  const handleResend = async () => {
    const email = getValues('email');
    if (!email) {
      setServerError('Please enter your email address first');
      return;
    }
    setServerError(null);
    setStatusMessage(null);
    try {
      await authApi.resendVerification({ email });
      setStatusMessage('A fresh verification code has been sent if your account is pending.');
      setCooldown(OTP_RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not resend OTP');
    }
  };

  return (
    <AuthLayout
      title="Verify your email"
      subtitle="Enter the 6-digit verification code sent to your inbox."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {serverError}
          </div>
        )}
        {statusMessage && (
          <div className="rounded-lg border border-accent-blue/50 bg-primary-light px-3.5 py-2.5 text-sm text-primary">
            {statusMessage}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-ink" htmlFor="verify-email">
            Email address
          </label>
          <input
            id="verify-email"
            type="email"
            {...register('email')}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            placeholder="you@example.com"
          />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>

        <div>
          <label className="block text-sm font-medium text-ink" htmlFor="verify-otp">
            6-digit OTP
          </label>
          <input
            id="verify-otp"
            type="text"
            inputMode="numeric"
            maxLength={6}
            {...register('otp')}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-center font-heading text-lg tracking-[0.5em] text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            placeholder="000000"
          />
          {errors.otp && <p className="mt-1 text-xs text-red-600">{errors.otp.message}</p>}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white dark:text-navy-deep transition-colors hover:bg-primary-hover disabled:opacity-60"
        >
          {isSubmitting ? 'Verifying...' : 'Verify Email'}
        </button>

        <div className="flex items-center justify-between pt-2 text-sm">
          <button
            type="button"
            disabled={cooldown > 0}
            onClick={handleResend}
            className="font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:text-ink-muted"
          >
            {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
          </button>
          <Link to="/login" className="text-ink-muted hover:text-ink">
            Back to Sign In
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
}
