export interface ApprovalDecision {
  approved: boolean;
  note?: string;
}

interface PendingApproval {
  runId: string;
  callId: string;
  toolName: string;
  args: Record<string, unknown>;
  createdAt: number;
  resolve: (decision: ApprovalDecision) => void;
}

const pendingApprovals = new Map<string, PendingApproval>();

function makeKey(runId: string, callId: string): string {
  return `${runId}::${callId}`;
}

export function waitForToolApproval(
  runId: string,
  callId: string,
  toolName: string,
  args: Record<string, unknown>,
  abortSignal?: AbortSignal,
  timeoutMs = 300_000
): Promise<ApprovalDecision> {
  const key = makeKey(runId, callId);

  return new Promise<ApprovalDecision>((resolve) => {
    let settled = false;
    const finish = (decision: ApprovalDecision) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      abortSignal?.removeEventListener('abort', onAbort);
      pendingApprovals.delete(key);
      resolve(decision);
    };

    const onAbort = () => {
      finish({ approved: false, note: 'Run aborted by user.' });
    };

    const timer = setTimeout(() => {
      finish({ approved: false, note: 'Approval request timed out after 5 minutes.' });
    }, timeoutMs);

    if (abortSignal?.aborted) {
      finish({ approved: false, note: 'Run aborted by user.' });
      return;
    }

    abortSignal?.addEventListener('abort', onAbort, { once: true });

    pendingApprovals.set(key, {
      runId,
      callId,
      toolName,
      args,
      createdAt: Date.now(),
      resolve: finish,
    });
  });
}

export function resolveToolApproval(
  runId: string,
  callId: string,
  decision: ApprovalDecision
): boolean {
  const key = makeKey(runId, callId);
  const entry = pendingApprovals.get(key);
  if (!entry) return false;
  entry.resolve(decision);
  return true;
}

export function listPendingApprovals() {
  return Array.from(pendingApprovals.values()).map((p) => ({
    runId: p.runId,
    callId: p.callId,
    toolName: p.toolName,
    args: p.args,
    createdAt: p.createdAt,
  }));
}
