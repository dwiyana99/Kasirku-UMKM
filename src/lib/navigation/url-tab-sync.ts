import { useCallback, useEffect, useRef, useState } from 'react';

export function tabValueToUrlSlug(value: string): string {
  return value.trim().toLowerCase().replace(/_/g, '-');
}

/**
 * Pure, testable resolver that reads a tab query parameter from a URL search string,
 * matching either exact value (case-insensitive), kebab-case slug, underscore slug,
 * or optional legacy aliases.
 */
export function resolveTabFromSearch<T extends string>(params: {
  search: string;
  paramKey?: string;
  allowedTabs: readonly T[];
  defaultTab: T;
  aliases?: Record<string, T>;
}): T {
  const key = params.paramKey ?? 'tab';
  const raw = new URLSearchParams(params.search).get(key);
  if (!raw) return params.defaultTab;

  const normalized = raw.trim().toLowerCase();
  if (!normalized) return params.defaultTab;

  if (params.aliases) {
    const aliasMatch =
      params.aliases[normalized] ??
      params.aliases[normalized.replace(/-/g, '_')] ??
      params.aliases[normalized.replace(/_/g, '-')];
    if (aliasMatch && params.allowedTabs.includes(aliasMatch)) {
      return aliasMatch;
    }
  }

  const normalizedSlug = tabValueToUrlSlug(normalized);
  for (const candidate of params.allowedTabs) {
    if (
      candidate.toLowerCase() === normalized ||
      tabValueToUrlSlug(candidate) === normalizedSlug
    ) {
      return candidate;
    }
  }

  return params.defaultTab;
}

/**
 * Pure, testable builder that returns the next relative URL with `paramKey` updated
 * (and strips the param when set back to `defaultTab` so default URLs stay clean).
 */
export function buildUrlWithSyncedTab(params: {
  pathname: string;
  search: string;
  hash?: string;
  paramKey?: string;
  nextTab: string;
  defaultTab?: string;
}): string {
  const key = params.paramKey ?? 'tab';
  const qs = new URLSearchParams(params.search);
  const slug = tabValueToUrlSlug(params.nextTab);

  if (params.defaultTab && params.nextTab === params.defaultTab) {
    qs.delete(key);
  } else {
    qs.set(key, slug);
  }

  const qsStr = qs.toString();
  const hashStr = params.hash ?? '';
  return `${params.pathname || '/'}${qsStr ? `?${qsStr}` : ''}${hashStr}`;
}

export interface UseUrlSyncedTabOptions<T extends string> {
  allowedTabs: readonly T[];
  defaultTab: T;
  paramKey?: string;
  aliases?: Record<string, T>;
  /** Default `'replace'` keeps browser history tidy; `'push'` lets Back button step across tabs */
  historyMode?: 'replace' | 'push';
}

/**
 * React hook that keeps an internal page/panel tab synchronized with a URL query parameter
 * (e.g. `?tab=env-secrets`), so browser refresh (F5 / mobile reload) stays on the exact tab
 * instead of resetting back to the default dashboard tab.
 */
export function useUrlSyncedTab<T extends string>(
  options: UseUrlSyncedTabOptions<T>,
): [T, (nextTab: T) => void] {
  const paramKey = options.paramKey ?? 'tab';
  const historyMode = options.historyMode ?? 'replace';

  // Store latest config in ref so callbacks stay referentially stable even if caller passes inline array literals
  const optsRef = useRef(options);
  optsRef.current = options;

  const readCurrentTab = useCallback((): T => {
    if (typeof window === 'undefined') return optsRef.current.defaultTab;
    return resolveTabFromSearch({
      search: window.location.search,
      paramKey,
      allowedTabs: optsRef.current.allowedTabs,
      defaultTab: optsRef.current.defaultTab,
      aliases: optsRef.current.aliases,
    });
  }, [paramKey]);

  const [activeTab, setActiveTabState] = useState<T>(readCurrentTab);

  // Sync if user uses browser Back / Forward buttons
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      setActiveTabState(readCurrentTab());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [readCurrentTab]);

  const setActiveTab = useCallback(
    (nextTab: T) => {
      setActiveTabState(nextTab);
      if (typeof window === 'undefined') return;

      const nextUrl = buildUrlWithSyncedTab({
        pathname: window.location.pathname,
        search: window.location.search,
        hash: window.location.hash,
        paramKey,
        nextTab,
        defaultTab: optsRef.current.defaultTab,
      });
      const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (nextUrl !== currentUrl) {
        if (historyMode === 'push') {
          window.history.pushState({}, '', nextUrl);
        } else {
          window.history.replaceState({}, '', nextUrl);
        }
      }
    },
    [paramKey, historyMode],
  );

  return [activeTab, setActiveTab];
}
