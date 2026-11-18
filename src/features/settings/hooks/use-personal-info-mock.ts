/**
 * Personal-info mock store (S2).
 *
 * Identity (display name/handle) stays canonical in `entities/user` (edit
 * flow owns it). Contact fields have no backend yet, so they live in this
 * module-level store for the session — same discipline as the mock
 * transport. Backend contract: `PUT /users/me` extended fields
 * (`schedule/settings-native-plan.md` §5).
 */

import { useState } from "react";

export type PersonalInfoMock = {
  email: string;
  phone: string;
  birthday: string;
  gender: string;
};

const store: PersonalInfoMock = {
  email: "ava@example.com",
  phone: "+84 900 000 000",
  birthday: "2004-05-20",
  gender: "Prefer not to say",
};

export function getPersonalInfoMock(): PersonalInfoMock {
  return { ...store };
}

export function usePersonalInfoMock() {
  const [draft, setDraft] = useState<PersonalInfoMock>(() => getPersonalInfoMock());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const set = (patch: Partial<PersonalInfoMock>): void => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setSaved(false);
  };

  const save = (): Promise<void> =>
    new Promise((resolve) => {
      setSaving(true);
      // Mock latency so the loading state is visible; no transport yet.
      setTimeout(() => {
        Object.assign(store, draft);
        setSaving(false);
        setSaved(true);
        resolve();
      }, 400);
    });

  return { draft, set, save, saving, saved };
}
