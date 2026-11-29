import {
  ApkDownloadState,
  AppUpdatePreferences,
  RemoteReleaseInfo,
  UpdateGraceRecord,
} from '../types';
import { convertToBengaliNumbers } from './bengaliUtils';

// Unique identity for THIS standalone app so updates from any cloned/other app are strictly rejected
export const APP_UPDATE_ID = 'union-voter-list-aistudio';
// No hardcoded cross-app repository or GitHub Pages fallback URL — updates only come from this app's own deployed repo
export const DEFAULT_REPO = '';
export const DEFAULT_LIVE_VERSION_URL = '';
export const UPDATE_PREFS_STORAGE_KEY = 'voter_app_update_prefs_v1';
export const UPDATE_DISMISSED_SESSION_KEY = 'dismissed_apk_update_version';
export const UPDATE_FIRST_SEEN_STORAGE_KEY = 'voter_update_first_seen_v1';
export const PENDING_UPDATE_CACHE_KEY = 'voter_pending_update_cache_v1';
export const MANDATORY_UPDATE_GRACE_MS = 3 * 60 * 60 * 1000; // 3 hours grace period

export const DEFAULT_UPDATE_PREFS: AppUpdatePreferences = {
  autoCheckEnabled: true,
  autoNotifyEnabled: true,
  skippedVersion: null,
  lastCheckedAt: null,
};

const memoryPrefsFallback: Record<string, string> = {};

function readStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {}
  return memoryPrefsFallback[key] || null;
}

function writeStorage(key: string, val: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, val);
    }
  } catch {}
  memoryPrefsFallback[key] = val;
}

export function loadUpdatePrefs(): AppUpdatePreferences {
  try {
    const raw = readStorage(UPDATE_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        autoCheckEnabled: parsed.autoCheckEnabled !== false,
        autoNotifyEnabled: parsed.autoNotifyEnabled !== false,
        skippedVersion: parsed.skippedVersion ? String(parsed.skippedVersion) : null,
        lastCheckedAt:
          typeof parsed.lastCheckedAt === 'number' && !Number.isNaN(parsed.lastCheckedAt)
            ? parsed.lastCheckedAt
            : null,
      };
    }
  } catch {}
  return { ...DEFAULT_UPDATE_PREFS };
}

export function saveUpdatePrefs(
  patch: Partial<AppUpdatePreferences>,
  silentEvent = false
): AppUpdatePreferences {
  const current = loadUpdatePrefs();
  const next: AppUpdatePreferences = {
    ...current,
    ...patch,
  };
  writeStorage(UPDATE_PREFS_STORAGE_KEY, JSON.stringify(next));
  if (!silentEvent && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('voter_update_prefs_changed', { detail: next }));
  }
  return next;
}

export function getSessionDismissedVersion(): string | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(UPDATE_DISMISSED_SESSION_KEY);
    }
  } catch {}
  return null;
}

export function setSessionDismissedVersion(versionName: string | null): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (versionName) {
        window.sessionStorage.setItem(UPDATE_DISMISSED_SESSION_KEY, versionName);
      } else {
        window.sessionStorage.removeItem(UPDATE_DISMISSED_SESSION_KEY);
      }
    }
  } catch {}
}

/**
 * Derive GitHub Pages version.json URL exclusively from this app's own configured repo slug ("owner/repo").
 * Never falls back to any hardcoded external/cloned repository.
 */
export function deriveGitHubPagesVersionUrl(repoSlug: string): string {
  const clean = String(repoSlug || '').trim();
  const match = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(clean);
  if (!match) return '';
  const owner = match[1].toLowerCase();
  const repo = match[2];
  return `https://${owner}.github.io/${repo}/version.json`;
}

/**
 * Extract explicit APP_ID marker from GitHub release notes (e.g. <!-- APP_ID:union-voter-list-aistudio -->)
 */
export function extractAppIdFromReleaseBody(body: string): string {
  const text = String(body || '');
  const htmlCommentMatch = /<!--\s*APP_ID\s*:\s*([A-Za-z0-9._-]+)\s*-->/i.exec(text);
  if (htmlCommentMatch) return htmlCommentMatch[1].trim();
  const plainMatch = /^\s*APP_ID\s*:\s*([A-Za-z0-9._-]+)\s*$/im.exec(text);
  if (plainMatch) return plainMatch[1].trim();
  return '';
}

export function extractVersionCodeFromReleaseBody(body: string): number {
  const text = String(body || '');
  const htmlCommentMatch = /<!--\s*VERSION_CODE\s*:\s*(\d+)\s*-->/i.exec(text);
  if (htmlCommentMatch) {
    const parsed = parseInt(htmlCommentMatch[1], 10);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  const markdownMatch = /Version\s*Code\s*:\s*`?(\d+)`?/i.exec(text);
  if (markdownMatch) {
    const parsed = parseInt(markdownMatch[1], 10);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

function stripAppIdMarkerFromNotes(body: string): string {
  return String(body || '')
    .replace(/<!--\s*APP_ID\s*:\s*[A-Za-z0-9._-]+\s*-->/gi, '')
    .replace(/<!--\s*VERSION_CODE\s*:\s*\d+\s*-->/gi, '')
    .trim();
}

/**
 * Returns true if apkUrl points to an immutable/specific release artifact rather than
 * the mutable `/releases/latest/download/` redirect (which silently downloads an OLD APK
 * whenever version.json drifts ahead of GitHub Releases).
 */
export function isVersionPinnedApkUrl(apkUrl: string, versionName = ''): boolean {
  const cleanUrl = String(apkUrl || '').trim();
  if (!cleanUrl) return false;
  if (/\/releases\/latest\/download\//i.test(cleanUrl)) {
    return false;
  }
  // If it's a GitHub release download URL, ensure it targets a specific tag (and matches versionName if given)
  const ghTagMatch = /\/releases\/download\/([^/]+)\//i.exec(cleanUrl);
  if (ghTagMatch && versionName) {
    const urlTag = ghTagMatch[1].replace(/^v/i, '').trim().toLowerCase();
    const expected = String(versionName).replace(/^v/i, '').trim().toLowerCase();
    if (urlTag && expected && urlTag !== expected) {
      return false;
    }
  }
  return true;
}

export function isValidFallbackVersionJson(remote: RemoteReleaseInfo | null): boolean {
  if (!remote) return false;
  if (remote.apkPublished === false) return false;
  if (!remote.apkUrl || !isVersionPinnedApkUrl(remote.apkUrl, remote.versionName)) {
    return false;
  }
  return true;
}

/**
 * Strict app isolation guard: rejects releases from any other/cloned app whose appId or repo doesn't match.
 */
export function isReleaseMatchingApp(
  remote: RemoteReleaseInfo | null,
  expectedAppId: string = APP_UPDATE_ID,
  expectedRepo?: string
): boolean {
  if (!remote) return false;
  const cleanExpectedId = String(expectedAppId || '').trim();
  const cleanRemoteId = String(remote.appId || '').trim();
  if (!cleanExpectedId || !cleanRemoteId || cleanRemoteId !== cleanExpectedId) {
    return false;
  }
  const cleanExpectedRepo = String(expectedRepo || '').trim().toLowerCase();
  const cleanRemoteRepo = String(remote.repo || '').trim().toLowerCase();
  if (cleanExpectedRepo && cleanRemoteRepo && cleanExpectedRepo !== cleanRemoteRepo) {
    return false;
  }
  return true;
}

export function parseVersionCodeFromTag(tag: string): number {
  const clean = String(tag || '').replace(/^v/i, '').trim();
  if (!clean) return 100;
  const parts = clean.split('.').map((n) => parseInt(n.replace(/\D/g, ''), 10) || 0);
  if (parts.length >= 3 && parts[0] === 1 && parts[1] === 0) {
    return 100 + parts[2];
  }
  if (parts.length >= 3) {
    return parts[0] * 10000 + parts[1] * 100 + parts[2];
  }
  const single = parseInt(clean.replace(/\D/g, ''), 10);
  return Number.isNaN(single) ? 100 : single;
}

export function compareVersionStrings(a: string, b: string): number {
  const pa = String(a || '0.0.0')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n.replace(/\D/g, ''), 10) || 0);
  const pb = String(b || '0.0.0')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n.replace(/\D/g, ''), 10) || 0);
  const maxLen = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < maxLen; i++) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

export function isRemoteVersionNewer(
  remoteCode: number,
  remoteName: string,
  installedCode: number,
  installedName: string
): boolean {
  const semverCmp = compareVersionStrings(remoteName, installedName);
  if (semverCmp > 0) return true;
  if (semverCmp < 0) return false;
  return Number(remoteCode || 0) > Number(installedCode || 0);
}

export function normalizeGitHubRelease(
  release: any,
  repoSlug = DEFAULT_REPO
): RemoteReleaseInfo | null {
  if (!release || typeof release !== 'object') return null;
  if (release.draft === true || release.prerelease === true) return null;
  const tagName = String(release.tag_name || '').trim();
  if (!tagName) return null;
  const cleanVersionName = tagName.replace(/^v/i, '');
  const rawBody = String(release.body || '');
  const explicitBodyCode = extractVersionCodeFromReleaseBody(rawBody);
  const remoteCode = explicitBodyCode || parseVersionCodeFromTag(tagName);

  const assets = Array.isArray(release.assets) ? release.assets : [];
  const apkAssets = assets.filter(
    (a: any) =>
      String(a?.name || '')
        .toLowerCase()
        .endsWith('.apk') && typeof a?.browser_download_url === 'string' && a.browser_download_url.trim()
  );
  // Prefer the immutable version-named APK asset (e.g. Union-Voter-App-v1.0.29.apk) over generic Union-Voter-App.apk
  const versionedApkAsset = apkAssets.find((a: any) =>
    String(a?.name || '')
      .toLowerCase()
      .includes(cleanVersionName.toLowerCase())
  );
  const apkAsset = versionedApkAsset || apkAssets[0];

  // Never fabricate a `/releases/latest/download/` fallback if the release has no published APK asset
  if (!apkAsset || !apkAsset.browser_download_url) {
    return null;
  }

  const cleanRepo = String(repoSlug || '').trim();
  const apkUrl = String(apkAsset.browser_download_url).trim();
  const appId = extractAppIdFromReleaseBody(rawBody);
  const cleanedNotes = stripAppIdMarkerFromNotes(rawBody);

  return {
    versionCode: remoteCode,
    versionName: cleanVersionName,
    apkUrl,
    releaseNotes:
      cleanedNotes ||
      'নতুন আপডেটে উন্নত পারফরম্যান্স, প্রিন্টিং ফিক্স এবং নতুন ফিচার যুক্ত করা হয়েছে।',
    publishedAt: release.published_at ? String(release.published_at) : undefined,
    appId: appId || undefined,
    repo: cleanRepo || undefined,
    releaseTag: tagName,
    apkPublished: true,
  };
}

export function normalizeVersionJson(
  data: any,
  repoSlug = DEFAULT_REPO
): RemoteReleaseInfo | null {
  if (!data || typeof data !== 'object') return null;
  const versionCode = Number(data.versionCode || 0);
  const versionName = String(data.versionName || '').replace(/^v/i, '').trim();
  if (!versionName && versionCode <= 0) return null;
  const resolvedRepo = String(data.repo || repoSlug || '').trim();
  const appId = String(data.appId || '').trim();
  const apkUrl = String(data.apkUrl || '').trim();
  const releaseTag = typeof data.releaseTag === 'string' ? data.releaseTag.trim() : undefined;
  const apkPublished = typeof data.apkPublished === 'boolean' ? data.apkPublished : undefined;

  return {
    versionCode: versionCode || parseVersionCodeFromTag(versionName),
    versionName: versionName || `1.0.${Math.max(0, versionCode - 100)}`,
    apkUrl,
    releaseNotes:
      String(data.releaseNotes || '').trim() ||
      'অ্যাপের নতুন ভার্সন প্রকাশিত হয়েছে। নতুন ফিচার পেতে এখনই আপডেট করুন।',
    appId: appId || undefined,
    repo: resolvedRepo || undefined,
    releaseTag: releaseTag || undefined,
    apkPublished,
  };
}

export function shouldShowAutoUpdatePopup(params: {
  remote: RemoteReleaseInfo | null;
  prefs: AppUpdatePreferences;
  globalAutoUpdateEnabled?: boolean;
  sessionDismissedVersion?: string | null;
}): boolean {
  const { remote, prefs, globalAutoUpdateEnabled = true, sessionDismissedVersion = null } = params;
  if (!remote) return false;
  if (globalAutoUpdateEnabled === false) return false;
  if (!prefs.autoCheckEnabled || !prefs.autoNotifyEnabled) return false;
  if (prefs.skippedVersion && prefs.skippedVersion === remote.versionName) return false;
  if (sessionDismissedVersion && sessionDismissedVersion === remote.versionName) return false;
  return true;
}

export function getAndroidNativeBridge(): any {
  if (typeof window !== 'undefined' && (window as any).AndroidNative) {
    return (window as any).AndroidNative;
  }
  return null;
}

export async function getInstalledAppVersion(): Promise<{
  appId: string;
  versionCode: number;
  versionName: string;
  repo: string;
  pagesVersionUrl: string;
  isAndroidNative: boolean;
}> {
  let appId = APP_UPDATE_ID;
  let installedCode = 100;
  let installedName = '1.0.0';
  let repoSlug = DEFAULT_REPO;
  let pagesVersionUrl = DEFAULT_LIVE_VERSION_URL;

  try {
    const localRes = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (localRes.ok) {
      const localData = await localRes.json();
      if (localData?.appId) appId = String(localData.appId).trim();
      if (localData?.versionCode) installedCode = Number(localData.versionCode);
      if (localData?.versionName) installedName = String(localData.versionName);
      if (typeof localData?.repo === 'string') repoSlug = localData.repo.trim();
      if (typeof localData?.pagesVersionUrl === 'string' && localData.pagesVersionUrl.trim()) {
        pagesVersionUrl = localData.pagesVersionUrl.trim();
      }
    }
  } catch {
    // ignore local fetch error
  }

  if (!pagesVersionUrl && repoSlug) {
    pagesVersionUrl = deriveGitHubPagesVersionUrl(repoSlug);
  }

  const native = getAndroidNativeBridge();
  let isAndroidNative = false;
  if (native) {
    isAndroidNative = true;
    try {
      if (typeof native.getAppVersionCode === 'function') {
        const code = Number(native.getAppVersionCode());
        if (code > 0) installedCode = code;
      }
      if (typeof native.getAppVersionName === 'function') {
        const name = String(native.getAppVersionName() || '').trim();
        if (name) installedName = name;
      }
    } catch {
      // ignore
    }
  }

  return {
    appId,
    versionCode: installedCode,
    versionName: installedName,
    repo: repoSlug,
    pagesVersionUrl,
    isAndroidNative,
  };
}

export interface UpdateCheckResult {
  appId: string;
  repo: string;
  updateSourceConfigured: boolean;
  installedCode: number;
  installedName: string;
  isAndroidNative: boolean;
  updateInfo: RemoteReleaseInfo | null;
  checkedAt: number;
  networkFailed: boolean;
}

export async function checkForAppUpdates(): Promise<UpdateCheckResult> {
  const installed = await getInstalledAppVersion();
  const checkedAt = Date.now();

  // If this standalone app has no dedicated GitHub repository configured in its own version.json,
  // never reach out to any hardcoded/cloned repo (prevents cross-app updates completely).
  if (!installed.repo) {
    clearUpdateGraceRecord();
    saveUpdatePrefs({ lastCheckedAt: checkedAt }, true);
    return {
      appId: installed.appId,
      repo: '',
      updateSourceConfigured: false,
      installedCode: installed.versionCode,
      installedName: installed.versionName,
      isAndroidNative: installed.isAndroidNative,
      updateInfo: null,
      checkedAt,
      networkFailed: false,
    };
  }

  let detectedRemote: RemoteReleaseInfo | null = null;
  let anyNetworkSucceeded = false;
  let githubAuthoritativeChecked = false;

  // 1. Primary & authoritative source: THIS app's own GitHub Releases API (only published APKs)
  try {
    const ghRes = await fetch(`https://api.github.com/repos/${installed.repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
    if (ghRes.ok) {
      anyNetworkSucceeded = true;
      const release = await ghRes.json();
      const parsed = normalizeGitHubRelease(release, installed.repo);
      if (parsed && isReleaseMatchingApp(parsed, installed.appId, installed.repo)) {
        // GitHub Releases returned a verified APK release for this app — treat it as authoritative
        // so a drifted/stale GitHub Pages version.json can NEVER advertise a fake higher version!
        githubAuthoritativeChecked = true;
        if (
          isRemoteVersionNewer(
            parsed.versionCode,
            parsed.versionName,
            installed.versionCode,
            installed.versionName
          )
        ) {
          detectedRemote = parsed;
        }
      }
    }
  } catch {
    // fallback below only when GitHub Releases API could not be reached
  }

  // 2. Fallback ONLY when GitHub Releases API did not return an authoritative APK release (e.g. rate limit)
  // AND strictly require a version-pinned APK URL (never unpinned /releases/latest/download/ redirects)
  const ownPagesUrl = installed.pagesVersionUrl || deriveGitHubPagesVersionUrl(installed.repo);
  if (!githubAuthoritativeChecked && !detectedRemote && ownPagesUrl) {
    try {
      const liveRes = await fetch(`${ownPagesUrl}?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (liveRes.ok) {
        anyNetworkSucceeded = true;
        const liveData = await liveRes.json();
        const parsed = normalizeVersionJson(liveData, installed.repo);
        if (
          parsed &&
          isReleaseMatchingApp(parsed, installed.appId, installed.repo) &&
          isValidFallbackVersionJson(parsed) &&
          isRemoteVersionNewer(
            parsed.versionCode,
            parsed.versionName,
            installed.versionCode,
            installed.versionName
          )
        ) {
          detectedRemote = parsed;
        }
      }
    } catch {
      // offline
    }
  }

  if (!detectedRemote && anyNetworkSucceeded) {
    clearUpdateGraceRecord();
  }

  saveUpdatePrefs({ lastCheckedAt: checkedAt }, true);

  return {
    appId: installed.appId,
    repo: installed.repo,
    updateSourceConfigured: true,
    installedCode: installed.versionCode,
    installedName: installed.versionName,
    isAndroidNative: installed.isAndroidNative,
    updateInfo: detectedRemote,
    checkedAt,
    networkFailed: !anyNetworkSucceeded,
  };
}

export function triggerUpdateNotifications(
  updateInfo: RemoteReleaseInfo,
  prefs: AppUpdatePreferences
): void {
  if (!prefs.autoNotifyEnabled) return;

  const native = getAndroidNativeBridge();
  if (native && typeof native.showUpdateNotification === 'function') {
    try {
      native.showUpdateNotification(updateInfo.versionName, updateInfo.apkUrl);
      return;
    } catch {
      // ignore
    }
  }

  // Browser Web Notification API when permitted
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      const n = new Notification(`🚀 নতুন অ্যাপ আপডেট এসেছে (v${updateInfo.versionName})`, {
        body: 'নতুন ফিচার পেতে অ্যাপের ভেতরে ঢুকে এখনই আপডেট করুন।',
        icon: './icon-192.png',
        tag: `voter-app-update-${updateInfo.versionName}`,
      });
      n.onclick = () => {
        window.focus();
        window.dispatchEvent(new Event('voter_open_update_modal'));
        n.close();
      };
    } catch {
      // ignore on platforms without Notification constructor
    }
  }
}

export async function refreshWebAppCachesAndReload(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => null)));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => null)));
    }
  } catch {
    // ignore
  }
  window.location.reload();
}

export function loadUpdateFirstSeen(): UpdateGraceRecord | null {
  try {
    const raw = readStorage(UPDATE_FIRST_SEEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.versionName === 'string' &&
      typeof parsed.firstDetectedAt === 'number' &&
      !Number.isNaN(parsed.firstDetectedAt) &&
      parsed.firstDetectedAt > 0
    ) {
      return {
        versionName: parsed.versionName,
        firstDetectedAt: parsed.firstDetectedAt,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function recordOrGetUpdateFirstSeen(
  versionName: string,
  now = Date.now()
): UpdateGraceRecord {
  const cleanVer = String(versionName || '').replace(/^v/i, '').trim();
  const existing = loadUpdateFirstSeen();
  if (existing && existing.versionName === cleanVer) {
    return existing;
  }
  const next: UpdateGraceRecord = {
    versionName: cleanVer,
    firstDetectedAt: now,
  };
  writeStorage(UPDATE_FIRST_SEEN_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function clearUpdateGraceRecord(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(UPDATE_FIRST_SEEN_STORAGE_KEY);
      window.localStorage.removeItem(PENDING_UPDATE_CACHE_KEY);
    }
  } catch {}
  delete memoryPrefsFallback[UPDATE_FIRST_SEEN_STORAGE_KEY];
  delete memoryPrefsFallback[PENDING_UPDATE_CACHE_KEY];
}

export function savePendingUpdateCache(remote: RemoteReleaseInfo | null): void {
  if (!remote) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(PENDING_UPDATE_CACHE_KEY);
      }
    } catch {}
    delete memoryPrefsFallback[PENDING_UPDATE_CACHE_KEY];
    return;
  }
  const tagged: RemoteReleaseInfo = {
    ...remote,
    appId: remote.appId || APP_UPDATE_ID,
  };
  writeStorage(PENDING_UPDATE_CACHE_KEY, JSON.stringify(tagged));
}

export function loadPendingUpdateCache(
  expectedAppId: string = APP_UPDATE_ID,
  expectedRepo?: string
): RemoteReleaseInfo | null {
  try {
    const raw = readStorage(PENDING_UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.versionName === 'string' && typeof parsed.apkUrl === 'string') {
      const candidate: RemoteReleaseInfo = {
        versionCode: Number(parsed.versionCode || parseVersionCodeFromTag(parsed.versionName)),
        versionName: parsed.versionName,
        apkUrl: parsed.apkUrl,
        releaseNotes: String(parsed.releaseNotes || ''),
        publishedAt: parsed.publishedAt ? String(parsed.publishedAt) : undefined,
        appId: typeof parsed.appId === 'string' ? parsed.appId : undefined,
        repo: typeof parsed.repo === 'string' ? parsed.repo : undefined,
        releaseTag: typeof parsed.releaseTag === 'string' ? parsed.releaseTag : undefined,
        apkPublished: typeof parsed.apkPublished === 'boolean' ? parsed.apkPublished : undefined,
      };
      // Automatically purge any legacy, cross-app, or unpinned `/releases/latest/download/` fake cached update
      if (
        !isReleaseMatchingApp(candidate, expectedAppId, expectedRepo) ||
        !isVersionPinnedApkUrl(candidate.apkUrl, candidate.versionName)
      ) {
        clearUpdateGraceRecord();
        return null;
      }
      return candidate;
    }
  } catch {
    // ignore
  }
  return null;
}

export interface UpdateGraceStatus {
  hasUpdate: boolean;
  isMandatory: boolean;
  remainingMs: number;
  elapsedMs: number;
  firstDetectedAt: number | null;
}

export function getUpdateGraceStatus(params: {
  remote: RemoteReleaseInfo | null;
  installedCode: number;
  installedName: string;
  now?: number;
}): UpdateGraceStatus {
  const { remote, installedCode, installedName, now = Date.now() } = params;
  if (
    !remote ||
    !isRemoteVersionNewer(remote.versionCode, remote.versionName, installedCode, installedName)
  ) {
    return {
      hasUpdate: false,
      isMandatory: false,
      remainingMs: 0,
      elapsedMs: 0,
      firstDetectedAt: null,
    };
  }

  const grace = recordOrGetUpdateFirstSeen(remote.versionName, now);
  savePendingUpdateCache(remote);
  const elapsedMs = Math.max(0, now - grace.firstDetectedAt);
  const remainingMs = Math.max(0, MANDATORY_UPDATE_GRACE_MS - elapsedMs);
  return {
    hasUpdate: true,
    isMandatory: remainingMs === 0,
    remainingMs,
    elapsedMs,
    firstDetectedAt: grace.firstDetectedAt,
  };
}

export function formatRemainingGraceBengali(remainingMs: number): string {
  if (remainingMs <= 0) return 'সময় শেষ (বাধ্যতামূলক)';
  const totalMinutes = Math.ceil(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours > 0 && mins > 0) {
    return `${convertToBengaliNumbers(hours)} ঘণ্টা ${convertToBengaliNumbers(mins)} মিনিট বাকি`;
  }
  if (hours > 0) {
    return `${convertToBengaliNumbers(hours)} ঘণ্টা বাকি`;
  }
  return `${convertToBengaliNumbers(Math.max(1, mins))} মিনিট বাকি`;
}

export function formatBytesBengali(bytes: number): string {
  if (!bytes || bytes <= 0) return '০ KB';
  if (bytes < 1024 * 1024) {
    const kb = Math.max(1, Math.round(bytes / 1024));
    return `${convertToBengaliNumbers(kb)} KB`;
  }
  const mb = (bytes / (1024 * 1024)).toFixed(1);
  return `${convertToBengaliNumbers(mb)} MB`;
}

export function createInitialDownloadState(
  versionName = '',
  apkUrl = ''
): ApkDownloadState {
  return {
    status: 'idle',
    versionName,
    apkUrl,
    downloadedBytes: 0,
    totalBytes: 0,
    percent: 0,
    speedBps: 0,
    errorMessage: null,
    fileName: versionName ? `Union-Voter-App-v${versionName}.apk` : 'Union-Voter-App.apk',
    blobUrl: null,
  };
}
