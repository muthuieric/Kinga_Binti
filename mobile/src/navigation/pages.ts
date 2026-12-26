import type { Action } from '@shared/auth';
import type { Key } from '@shared/i18n';
import type { TabParamList } from './types';

export type PageName = Exclude<keyof TabParamList, 'Home' | 'Capture' | 'Narratives' | 'Stats' | 'More'>;

/** The screens listed under More, and who may open them. The server decides on its own. */
export const PAGES: { screen: PageName; label: Key; action?: Action }[] = [
  { screen: 'Review', label: 'review', action: 'reviewStories' },
  { screen: 'Signals', label: 'map', action: 'readReports' },
  { screen: 'Accuracy', label: 'validation', action: 'readReports' },
  { screen: 'Consent', label: 'ethics', action: 'readConsentLedger' },
  { screen: 'Users', label: 'users', action: 'manageUsers' },
  { screen: 'Translate', label: 'translate' },
];
