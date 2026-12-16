/**
 * Account data-export section (S2, extracted from the legacy account screen;
 * S6 moved it into the Data & Storage screen).
 *
 * Logic unchanged: profile + posts JSON summary, inline error with retry.
 * `account-export-*` testIDs stay stable across the move.
 */

import { useState } from "react";

import { useExportMyData } from "@/entities/account";
import { formatRelative } from "@/shared/lib/date";
import { Button, Text } from "@/shared/ui";

import { AccountSection } from "./account-section";

export function AccountExportSection() {
  const exportData = useExportMyData();
  const [error, setError] = useState<string | null>(null);

  return (
    <AccountSection title="Export my data" testID="account-export-section">
      <Text variant="caption" color="textSecondary">
        Download your profile + posts (JSON).
      </Text>
      {exportData.data ? (
        <Text variant="body" testID="account-export-summary">
          {exportData.data.profile.displayName} (@{exportData.data.profile.handle}) •{" "}
          {exportData.data.posts.length} posts • {formatRelative(exportData.data.exportedAt)}
        </Text>
      ) : null}
      {error ? (
        <Text variant="caption" color="danger" testID="account-export-error">
          {error}
        </Text>
      ) : null}
      <Button
        title={exportData.isPending ? "Exporting…" : "Export JSON"}
        size="sm"
        variant="secondary"
        testID="account-export-button"
        disabled={exportData.isPending}
        loading={exportData.isPending}
        onPress={() => {
          setError(null);
          exportData.mutate(undefined, {
            onError: () => {
              setError("Couldn't export your data. Tap to retry.");
            },
          });
        }}
      />
    </AccountSection>
  );
}
