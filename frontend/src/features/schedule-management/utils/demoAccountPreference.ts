import { useMemo, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { i18n } from '../../../components/ensureAuthLogsI18n';

export type DemoAccountId = 'supervisor' | 'employee';

export type DemoAccount = {
  id: DemoAccountId;
  name: string;
  title: string;
};

export const DEMO_ACCOUNTS: DemoAccount[] = [
  { id: 'supervisor', name: 'Luna', get title() { return i18n.t('authAccess.shell.demoSupervisorTitle'); } },
  { id: 'employee', name: 'Arlen', get title() { return i18n.t('authAccess.shell.demoEmployeeTitle'); } },
];

const STORAGE_KEY = 'syncdrive_vtms_demo_account';

function parseAccountId(raw: string | null): DemoAccountId {
  return raw === 'employee' ? 'employee' : 'supervisor';
}

function readAccountId(): DemoAccountId {
  try {
    return parseAccountId(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'supervisor';
  }
}

let currentId: DemoAccountId = typeof window === 'undefined' ? 'supervisor' : readAccountId();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function getDemoAccount(): DemoAccount {
  return DEMO_ACCOUNTS.find((item) => item.id === currentId) ?? DEMO_ACCOUNTS[0];
}

export function setDemoAccountId(id: DemoAccountId) {
  currentId = id;
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // ignore
  }
  emit();
}

export function subscribeDemoAccount(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  return () => listeners.delete(onStoreChange);
}

export function useDemoAccount(): [DemoAccount, (id: DemoAccountId) => void] {
  const { t, i18n: activeI18n } = useTranslation();
  const base = useSyncExternalStore(subscribeDemoAccount, getDemoAccount, getDemoAccount);
  const localized = useMemo<DemoAccount>(
    () => ({
      id: base.id,
      name: base.name,
      title: base.id === 'employee'
        ? t('authAccess.shell.demoEmployeeTitle')
        : t('authAccess.shell.demoSupervisorTitle'),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base.id, base.name, t, activeI18n.language],
  );
  return [localized, setDemoAccountId];
}
