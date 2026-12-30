import React from 'react';

/**
 * Floating bottom backup/offline bar intentionally retired.
 * All Ably Live Sync status, scheduled DB backup progress, auto next-day catch-up,
 * custom backup hour picker, manual Backup DB trigger, and Backup History Logs
 * are now unified inside the top-bar `ConnectionSyncBadge` popover so the workspace
 * remains uncluttered across Web, PWA, and APK.
 */
export const OfflineIndicator: React.FC = () => {
  return null;
};
