/**
 * Security model — plain types (S2).
 *
 * No imports, so the model stays standalone.
 * 2FA enroll is two-step: `enable` returns a setup payload, `confirm`
 * flips `enabled`. Login alerts is a single viewer boolean.
 */

export type TwoFactorStatus = {
  enabled: boolean;
};

export type TwoFactorSetup = {
  secret: string;
  otpauthUrl: string;
};

export type LoginAlerts = {
  enabled: boolean;
};
