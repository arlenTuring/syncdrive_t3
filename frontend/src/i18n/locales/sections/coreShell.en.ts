import type { zhCoreShell } from './coreShell.zh';

type DeepStringify<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepStringify<T[K]>;
};

export const enCoreShell: DeepStringify<typeof zhCoreShell> = {
  appShell: {
    checkingSession: 'Checking sign-in status…',
    loadFailedTitle: 'Failed to load application',
    loadingWorkspace: 'Loading workspace…',
    notifications: {
      unread: 'Unread',
      loadFailedStatus: 'Failed to load notifications ({{status}})',
      loadFailed: 'Failed to load notifications',
      markReadFailed: 'Failed to mark as read',
    },
  },
};
