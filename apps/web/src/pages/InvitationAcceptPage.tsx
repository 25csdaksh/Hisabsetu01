import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { groupApi } from '@/services/groupApi';

export function InvitationAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const acceptMutation = useMutation({
    mutationFn: () => groupApi.acceptInvitation(token ?? ''),
    onSuccess: (res) => navigate(`/groups/${res.groupId}`, { replace: true }),
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Unable to accept'),
  });

  const rejectMutation = useMutation({
    mutationFn: () => groupApi.rejectInvitation(token ?? ''),
    onSuccess: () => navigate('/groups', { replace: true }),
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Unable to reject'),
  });

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-border bg-surface p-8 text-center shadow-card">
      <h1 className="font-heading text-2xl font-bold text-ink">Group Invitation</h1>
      <p className="mt-2 text-sm text-ink-muted">
        You have been invited to collaborate on shared group expenses in HisabSetu.
      </p>

      {errorMsg && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="mt-6 flex justify-center gap-3">
        <button
          type="button"
          onClick={() => rejectMutation.mutate()}
          disabled={rejectMutation.isPending || acceptMutation.isPending}
          className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
        >
          Decline
        </button>
        <button
          type="button"
          onClick={() => acceptMutation.mutate()}
          disabled={acceptMutation.isPending || rejectMutation.isPending}
          className="rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover"
        >
          {acceptMutation.isPending ? 'Joining...' : 'Accept & Join Group'}
        </button>
      </div>
    </div>
  );
}
