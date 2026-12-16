/**
 * Security queries (S2).
 *
 * 2FA enroll/confirm/disable invalidate the status so the section flips at
 * once. Login alerts flip optimistically with rollback (same discipline as
 * notif prefs); transport failures surface inline with per-row retry.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/shared/query";

import {
  confirmTwoFactorRemote,
  disableTwoFactorRemote,
  enableTwoFactorRemote,
  fetchLoginAlerts,
  fetchTwoFactorStatus,
  updateLoginAlertsRemote,
} from "./api";

export type QueryFetchOptions = {
  fetchImpl?: typeof fetch;
};

export function useTwoFactorStatus(opts: QueryFetchOptions = {}) {
  return useQuery({
    queryKey: queryKeys.securityTwoFactor(),
    queryFn: async () => {
      const status = await fetchTwoFactorStatus(opts);
      if (!status) throw new Error("Couldn't load two-step verification.");
      return status;
    },
    staleTime: 30_000,
  });
}

export function useEnableTwoFactor(opts: QueryFetchOptions = {}) {
  return useMutation({
    mutationFn: async () => {
      const setup = await enableTwoFactorRemote(opts);
      if (!setup) throw new Error("Couldn't start setup. Tap to retry.");
      return setup;
    },
  });
}

export function useConfirmTwoFactor(opts: QueryFetchOptions = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) => {
      const ok = await confirmTwoFactorRemote(code.trim(), opts);
      if (!ok) throw new Error("That code didn't work. Check and try again.");
      return ok;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.securityTwoFactor() });
    },
  });
}

export function useDisableTwoFactor(opts: QueryFetchOptions = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const ok = await disableTwoFactorRemote(opts);
      if (!ok) throw new Error("Couldn't turn off two-step verification. Tap to retry.");
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.securityTwoFactor() });
    },
  });
}

export function useLoginAlerts(opts: QueryFetchOptions = {}) {
  return useQuery({
    queryKey: queryKeys.securityLoginAlerts(),
    queryFn: async () => {
      const alerts = await fetchLoginAlerts(opts);
      if (!alerts) throw new Error("Couldn't load login alerts.");
      return alerts;
    },
    staleTime: 30_000,
  });
}

export function useUpdateLoginAlerts(opts: QueryFetchOptions = {}) {
  const qc = useQueryClient();
  const key = queryKeys.securityLoginAlerts();
  return useMutation({
    mutationFn: async (enabled: boolean) => {
      const next = await updateLoginAlertsRemote(enabled, opts);
      if (!next) throw new Error("Couldn't save login alerts. Toggle again to retry.");
      return next;
    },
    onMutate: async (enabled: boolean) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<{ enabled: boolean }>(key);
      qc.setQueryData(key, { enabled });
      return { previous };
    },
    onError: (_error, _enabled, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
    },
  });
}
