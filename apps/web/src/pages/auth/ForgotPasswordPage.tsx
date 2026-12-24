import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { forgotPasswordSchema } from '@hisabsetu/validation';
import type { z } from 'zod';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { authApi } from '@/services/authApi';

type ForgotFormValues = z.infer<typeof forgotPasswordSchema>;

export function ForgotPasswordPage() {
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
  });

  const onSubmit = async (values: ForgotFormValues) => {
    setServerError(null);
    try {
      await authApi.forgotPassword(values);
      setSubmitted(true);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Request failed');
    }
  };

  return (
    <AuthLayout
      title="Forgot password"
      subtitle="Enter your email address and we'll send you a reset link."
    >
      {submitted ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-accent-blue/50 bg-primary-light p-4 text-sm text-primary">
            If an account with that email exists, a password reset link has been sent. Please check
            your inbox.
          </div>
          <Link
            to="/login"
            className="block w-full rounded-xl bg-primary px-4 py-2.5 text-center text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover"
          >
            Return to Sign In
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {serverError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {serverError}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-ink" htmlFor="forgot-email">
              Email address
            </label>
            <input
              id="forgot-email"
              type="email"
              {...register('email')}
              className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              placeholder="you@example.com"
            />
            {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white dark:text-navy-deep transition-colors hover:bg-primary-hover disabled:opacity-60"
          >
            {isSubmitting ? 'Sending...' : 'Send Reset Link'}
          </button>

          <p className="text-center text-sm text-ink-muted">
            Remembered your password?{' '}
            <Link to="/login" className="font-semibold text-primary hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
