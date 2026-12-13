import React, { useState, useEffect, useRef, useCallback } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { auth } from './lib/firebase';
import { Voter, AppGlobalConfig, AppSearchFilters, AppSettings, SavedAppState } from './types';
import { prepareVoter } from './lib/bengaliUtils';
import { registerVillageWard } from './lib/villageWardMap';
import { LoginScreen } from './components/LoginScreen';
import { LoadingScreen } from './components/LoadingScreen';
import { HomeScreen } from './components/HomeScreen';
import { SearchScreen } from './components/SearchScreen';
import { AnalyticsScreen } from './components/AnalyticsScreen';
import { NavigationDock } from './components/NavigationDock';
import { LogoutModal } from './components/LogoutModal';
import { AnotherDeviceModal } from './components/AnotherDeviceModal';
import { Toast } from './components/Toast';
import { InstallPwaBanner } from './components/InstallPwaBanner';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { VoterSlipModal } from './components/VoterSlipModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import {
  DEFAULT_APP_CONFIG,
  clientRegisterSession,
  clientHeartbeat,
  clientEndSession,
  loadStoredAdminEmails,
  loadStoredAppConfig,
} from './lib/clientAdminStore';
import {
  cloudRegisterSession,
  cloudHeartbeat,
  cloudEndSession,
  getCloudAdminEmails,
  listenForSessionTermination,
  subscribeAppGlobalConfig,
} from './lib/cloudStore';
import { isEmailAdmin } from './lib/adminUtils';
import {
  hasValidVillagesData,
  isDeviceOffline,
  loadVillagesFromOfflineCache,
  saveVillagesToOfflineCache,
} from './lib/offlineVoterCache';
import {
  clearLoginTimestamp,
  getLoginExpiryStatus,
  recordSuccessfulLoginTimestamp,
} from './lib/sessionExpiryUtils';

export const App: React.FC = () => {
  const initialDevEmail =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('dev_user') ||
        localStorage.getItem('voter_dev_test_email')
      : null;

  const [currentUser, setCurrentUser] = useState<User | null>(
    initialDevEmail ? ({ email: initialDevEmail } as any) : null
  );
  const [isAuthChecking, setIsAuthChecking] = useState(!initialDevEmail);
  const [authStatusText, setAuthStatusText] = useState('নিরাপত্তা যাচাই করা হচ্ছে...');
  const [villagesData, setVillagesData] = useState<Record<string, Voter[]>>({});
  const [activeScreen, setActiveScreen] = useState<'home' | 'search' | 'analytics'>('home');
  const [activeVillageKey, setActiveVillageKey] = useState<string>('');
  const [searchTitle, setSearchTitle] = useState<string>('');
  const [currentVoters, setCurrentVoters] = useState<Voter[]>([]);
  const [analyticsVillage, setAnalyticsVillage] = useState<string>('all');

  // State saved across reloads
  const [savedSearch, setSavedSearch] = useState<AppSearchFilters>({
    serial: '',
    name: '',
    father: '',
    mother: '',
    dob: '',
    profession: '',
    gender: '',
  });
  const [savedSettings, setSavedSettings] = useState<AppSettings>({
    fullList: false,
    stats: false,
    migrated: false,
  });

  // Modals & Notifications
  const [isLogoutOpen, setIsLogoutOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isAnotherDeviceOpen, setIsAnotherDeviceOpen] = useState(false);
  const [isSlipModalOpen, setIsSlipModalOpen] = useState(false);
  const [slipModalVoter, setSlipModalVoter] = useState<Voter | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [appConfig, setAppConfig] = useState<AppGlobalConfig>(() => loadStoredAppConfig());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [loginAlert, setLoginAlert] = useState<{ text: string; isError: boolean } | null>(null);

  const handleOpenSlipModal = (voter?: Voter | null) => {
    setSlipModalVoter(voter || null);
    setIsSlipModalOpen(true);
  };

  const sessionIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const sessionListenerUnsubRef = useRef<(() => void) | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  }, []);

  const perform24HourAutoLogout = useCallback(async (email?: string | null) => {
    if (sessionListenerUnsubRef.current) {
      sessionListenerUnsubRef.current();
      sessionListenerUnsubRef.current = null;
    }
    if (sessionIntervalRef.current) {
      clearInterval(sessionIntervalRef.current);
      sessionIntervalRef.current = null;
    }

    const sessionId = localStorage.getItem('voter_device_session_id');
    clearLoginTimestamp();
    localStorage.removeItem('voter_device_session_id');
    localStorage.removeItem('voterAppSavedState');
    localStorage.removeItem('voter_dev_test_email');
    isDevUserActiveRef.current = false;

    if (email && sessionId) {
      try {
        clientEndSession(sessionId, email, 'logout');
      } catch {}
      if (!isDeviceOffline()) {
        cloudEndSession(sessionId, email, 'logout').catch(() => {});
      }
    }

    await signOut(auth).catch(() => {});
    setIsLogoutOpen(false);
    setIsAnotherDeviceOpen(false);
    setCurrentUser(null);
    setActiveScreen('home');
    setLoginAlert({
      text: '⏰ ২৪ ঘণ্টা পূর্ণ হয়েছে! নিরাপত্তার স্বার্থে আপনার অ্যাকাউন্ট স্বয়ংক্রিয়ভাবে লগআউট হয়েছে। অনুগ্রহ করে পুনরায় লগইন করুন।',
      isError: true,
    });
  }, []);

  // Check URL params for logged_out
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const loggedOutParam = params.get('logged_out');
    if (loggedOutParam === 'another_device') {
      setLoginAlert({
        text: '⚠️ আপনার অ্যাকাউন্টটি অন্য একটি মোবাইলে লগইন করা হয়েছে! এক সাথে কেবল একটি মোবাইলেই ব্যবহার করা যাবে, তাই এই ডিভাইসটি স্বয়ংক্রিয়ভাবে লগআউট করা হয়েছে।',
        isError: true,
      });
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (loggedOutParam === '1') {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  // Verify Admin Permissions for currentUser (Cloud Database first + Local Store fallback)
  useEffect(() => {
    if (!currentUser?.email) {
      setIsAdmin(false);
      return;
    }
    const cleanEmail = currentUser.email.trim().toLowerCase();

    getCloudAdminEmails()
      .then((admins) => {
        const userIsAdmin = isEmailAdmin(cleanEmail, admins);
        setIsAdmin(userIsAdmin);
      })
      .catch(() => {
        const storedAdmins = loadStoredAdminEmails();
        const userIsAdmin = isEmailAdmin(cleanEmail, storedAdmins);
        setIsAdmin(userIsAdmin);
      });
  }, [currentUser]);

  // Real-time Global App Config listener (Announcement Banner, Maintenance Mode, Single-Device Policy)
  useEffect(() => {
    const unsubCfg = subscribeAppGlobalConfig((cfg) => {
      setAppConfig(cfg || DEFAULT_APP_CONFIG);
    });
    const onLocalCfgUpdate = () => {
      setAppConfig(loadStoredAppConfig());
    };
    window.addEventListener('voter_app_config_changed', onLocalCfgUpdate);
    return () => {
      try {
        unsubCfg();
      } catch {}
      window.removeEventListener('voter_app_config_changed', onLocalCfgUpdate);
    };
  }, []);

  // Helper to resolve static asset path relative to current app URL
  const getStaticUrl = useCallback((path: string) => {
    const clean = path.replace(/^\.?\//, '');
    try {
      return new URL(clean, window.location.href).href;
    } catch {
      return `./${clean}`;
    }
  }, []);

  // Fetch village data (online API/static, APK bundled static assets, or offline IndexedDB cache)
  const loadVillages = useCallback(async () => {
    const isAndroidLocalAssets =
      typeof window !== 'undefined' &&
      window.location.hostname === 'appassets.androidplatform.net';

    if (!isAndroidLocalAssets && !isDeviceOffline()) {
      try {
        const res = await fetch('/api/villages-data');
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const rawData = await res.json();
          if (rawData && Object.keys(rawData).length > 0) {
            const prepared: Record<string, Voter[]> = {};
            for (const [village, voters] of Object.entries(rawData)) {
              prepared[village] = (voters as Voter[]).map((v) => prepareVoter(v, village));
            }
            if (hasValidVillagesData(prepared)) {
              setVillagesData(prepared);
              saveVillagesToOfflineCache(prepared).catch(() => false);
              return prepared;
            }
          }
        }
      } catch (e) {
        console.warn('API villages fetch fallback to static:', e);
      }
    }

    // Static fallback using relative paths (bundles locally inside Android APK & Service Worker cache)
    const fallbackData: Record<string, Voter[]> = {};
    let villageFolders = [
      'pathamara',
      'cotobadura',
      'village_3',
      'sankibhanga',
      'hoglabuniya',
      'borobadura',
      'charhoglabuniya',
      'godara',
      'guabariya',
      'kalikabari',
    ];

    try {
      const vfRes = await fetch(getStaticUrl('villages/villages.json'));
      const ct = vfRes.headers.get('content-type') || '';
      if (vfRes.ok && ct.includes('application/json')) {
        const folders = await vfRes.json();
        if (Array.isArray(folders) && folders.length > 0) {
          villageFolders = folders;
        }
      }
    } catch (e) {}

    for (const folder of villageFolders) {
      try {
        let vName = folder;
        let vWardNo: string | undefined;
        if (folder === 'cotobadura') vName = 'ছোট বাদুরা';
        if (folder === 'pathamara') vName = 'পাঠামারা';

        try {
          const infoRes = await fetch(getStaticUrl(`villages/${folder}/info.json`));
          const infoCt = infoRes.headers.get('content-type') || '';
          if (infoRes.ok && infoCt.includes('application/json')) {
            const info = await infoRes.json();
            if (info?.name) vName = info.name;
            if (info?.wardNo) {
              vWardNo = String(info.wardNo).trim();
              registerVillageWard(vName, vWardNo);
            }
          }
        } catch (e) {}

        const list: Voter[] = [];
        try {
          const mRes = await fetch(getStaticUrl(`villages/${folder}/male.json`));
          const mCt = mRes.headers.get('content-type') || '';
          if (mRes.ok && mCt.includes('application/json')) {
            const males = await mRes.json();
            if (Array.isArray(males)) {
              list.push(
                ...males.map((v) => ({
                  ...v,
                  gender: v.gender || 'পুরুষ',
                  villageName: vName,
                  wardNo: v.wardNo || vWardNo,
                }))
              );
            }
          }
        } catch (e) {}

        try {
          const fRes = await fetch(getStaticUrl(`villages/${folder}/female.json`));
          const fCt = fRes.headers.get('content-type') || '';
          if (fRes.ok && fCt.includes('application/json')) {
            const females = await fRes.json();
            if (Array.isArray(females)) {
              list.push(
                ...females.map((v) => ({
                  ...v,
                  gender: v.gender || 'মহিলা',
                  villageName: vName,
                  wardNo: v.wardNo || vWardNo,
                }))
              );
            }
          }
        } catch (e) {}

        if (list.length > 0) {
          fallbackData[vName] = list.map((v) => prepareVoter(v, vName));
        }
      } catch (e) {}
    }

    if (hasValidVillagesData(fallbackData)) {
      setVillagesData(fallbackData);
      saveVillagesToOfflineCache(fallbackData).catch(() => false);
      return fallbackData;
    }

    // Final offline IndexedDB fallback (guarantees full PWA/Web offline availability after initial login)
    const cachedData = await loadVillagesFromOfflineCache();
    if (cachedData && hasValidVillagesData(cachedData)) {
      setVillagesData(cachedData);
      return cachedData;
    }

    setVillagesData(fallbackData);
    return fallbackData;
  }, [getStaticUrl]);

  const isDevUserActiveRef = useRef(Boolean(initialDevEmail));
  const villagesDataRef = useRef(villagesData);
  villagesDataRef.current = villagesData;

  // Browser testing helper to verify UI flows
  useEffect(() => {
    if (initialDevEmail) {
      loadVillages();
    }
    if (typeof window !== 'undefined') {
      (window as any).__SET_DEV_USER__ = async (email: string) => {
        isDevUserActiveRef.current = true;
        setCurrentUser({ email } as any);
        setIsAuthChecking(false);
        if (Object.keys(villagesDataRef.current).length === 0) {
          await loadVillages();
        }
      };
    }
  }, [initialDevEmail, loadVillages]);

  // Listen for Firebase Auth state changes
  useEffect(() => {
    // Safety fallback timeout to prevent infinite spinner
    const authSafetyTimer = setTimeout(() => {
      setIsAuthChecking((prev) => {
        if (prev) {
          console.warn('Auth check safety fallback triggered');
          return false;
        }
        return false;
      });
    }, 1500);

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      clearTimeout(authSafetyTimer);
      if (isDevUserActiveRef.current && !user) {
        setIsAuthChecking(false);
        return;
      }
      if (user) {
        const fallbackSignInMs = user.metadata?.lastSignInTime
          ? Date.parse(user.metadata.lastSignInTime)
          : null;
        const expiry = getLoginExpiryStatus({
          email: user.email,
          fallbackSignInTimeMs: Number.isNaN(fallbackSignInMs as number) ? null : fallbackSignInMs,
        });

        if (expiry.isExpired) {
          await perform24HourAutoLogout(user.email);
          setIsAuthChecking(false);
          return;
        }

        setCurrentUser(user);
        setAuthStatusText('ভোটার ডাটা লোড হচ্ছে...');

        // Register / validate device session
        let mySessionId = localStorage.getItem('voter_device_session_id');
        if (!mySessionId) {
          mySessionId = 'sess_' + Date.now() + '_' + Math.random().toString(36).substring(2, 10);
          localStorage.setItem('voter_device_session_id', mySessionId);
        }

        if (user.email) {
          const ua = navigator.userAgent;
          let detectedDevice = 'Mobile Web';
          if (/Android/i.test(ua)) detectedDevice = 'Android Mobile';
          else if (/iPhone|iPad|iPod/i.test(ua)) detectedDevice = 'iOS Device';
          else if (/Windows/i.test(ua)) detectedDevice = 'Windows PC';
          else if (/Macintosh/i.test(ua)) detectedDevice = 'Mac Computer';

          // Clean up any existing listeners before setting up new ones
          if (sessionListenerUnsubRef.current) {
            sessionListenerUnsubRef.current();
            sessionListenerUnsubRef.current = null;
          }
          if (sessionIntervalRef.current) {
            clearInterval(sessionIntervalRef.current);
            sessionIntervalRef.current = null;
          }

          // 1. Client store backup for offline resilience (instant, synchronous)
          clientRegisterSession(user.email, mySessionId, detectedDevice);

          // 2. Central Firebase Cloud Session Registration asynchronously (never blocks offline app open)
          cloudRegisterSession(user.email, mySessionId, detectedDevice)
            .then(async (res) => {
              if (res.isBlocked) {
                await signOut(auth).catch(() => {});
                setCurrentUser(null);
                setLoginAlert({
                  text: '🚫 আপনার অ্যাকাউন্টটি অ্যাডমিন কর্তৃক ব্লক করা হয়েছে।',
                  isError: true,
                });
                return;
              }
              if (res.maintenanceBlocked) {
                await signOut(auth).catch(() => {});
                setCurrentUser(null);
                setLoginAlert({
                  text: `🔧 ${res.maintenanceMessage || 'সিস্টেম রক্ষণাবেক্ষণের কাজ চলছে।'}`,
                  isError: true,
                });
              }
            })
            .catch((err) => {
              console.warn('Notice: cloudRegisterSession background fallback:', err);
            });

          // 3. Server API registration if backend dev server is running
          if (!isDeviceOffline()) {
            fetch('/api/session/register', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email: user.email, sessionId: mySessionId, deviceName: detectedDevice }),
            }).catch(() => null);
          }

          // 4. Set up periodic heartbeat (every 8 seconds) and session validation
          sessionIntervalRef.current = setInterval(async () => {
            const currentSid = localStorage.getItem('voter_device_session_id');
            if (!currentSid || !user.email) return;

            clientHeartbeat(currentSid);
            if (isDeviceOffline()) return;

            cloudHeartbeat(currentSid, user.email);

            try {
              const valRes = await fetch(
                `/api/session/validate?email=${encodeURIComponent(user.email)}&sessionId=${encodeURIComponent(currentSid)}`
              );
              const vct = valRes.headers.get('content-type') || '';
              if (valRes.ok && vct.includes('application/json')) {
                const data = await valRes.json();
                if (data.isValid === false && data.reason === 'another_device_logged_in') {
                  const activeSid = localStorage.getItem('voter_device_session_id');
                  if (activeSid === mySessionId && !isLoggingOut) {
                    if (sessionIntervalRef.current) {
                      clearInterval(sessionIntervalRef.current);
                      sessionIntervalRef.current = null;
                    }
                    setIsAnotherDeviceOpen(true);
                  }
                }
              }
            } catch {}
          }, 8000);

          // 5. Real-time Firebase Cloud listener for remote kicks, another device login, or live admin block
          try {
            sessionListenerUnsubRef.current = listenForSessionTermination(
              mySessionId,
              (reason) => {
                const currentSid = localStorage.getItem('voter_device_session_id');
                if (reason === 'user_blocked') {
                  if (sessionIntervalRef.current) {
                    clearInterval(sessionIntervalRef.current);
                    sessionIntervalRef.current = null;
                  }
                  localStorage.removeItem('voter_device_session_id');
                  signOut(auth).catch(() => {});
                  setCurrentUser(null);
                  setLoginAlert({
                    text: '🚫 আপনার অ্যাকাউন্টটি অ্যাডমিন কর্তৃক ব্লক করা হয়েছে।',
                    isError: true,
                  });
                  return;
                }
                if (currentSid === mySessionId && !isLoggingOut) {
                  if (sessionIntervalRef.current) {
                    clearInterval(sessionIntervalRef.current);
                    sessionIntervalRef.current = null;
                  }
                  setIsAnotherDeviceOpen(true);
                }
              },
              user.email
            );
          } catch {}
        }

        const data = await loadVillages();

        // Restore saved app state if available
        const savedRaw = localStorage.getItem('voterAppSavedState');
        if (savedRaw) {
          try {
            const state: SavedAppState = JSON.parse(savedRaw);
            if (state.activeVillage) {
              if (state.activeVillage === 'all') {
                const allList = Object.values(data).flat();
                setSearchTitle('সকল গ্রাম');
                setActiveVillageKey('all');
                setCurrentVoters(allList);
                setSavedSearch(state.search);
                setSavedSettings(state.settings);
                setActiveScreen('search');
              } else if (data[state.activeVillage]) {
                setSearchTitle(state.activeVillage);
                setActiveVillageKey(state.activeVillage);
                setCurrentVoters(data[state.activeVillage]);
                setSavedSearch(state.search);
                setSavedSettings(state.settings);
                setActiveScreen('search');
              }
            }
          } catch (e) {}
        }

        setIsAuthChecking(false);
      } else {
        setCurrentUser(null);
        if (sessionIntervalRef.current) clearInterval(sessionIntervalRef.current);
        setIsAuthChecking(false);
      }
    });

    return () => {
      unsubscribe();
      if (sessionIntervalRef.current) clearInterval(sessionIntervalRef.current);
    };
  }, [loadVillages, perform24HourAutoLogout]);

  // Continuous 24-hour login enforcement while app is open or resumed from background
  useEffect(() => {
    if (!currentUser?.email) return;

    const verify24HourWindow = () => {
      const rawLastSignIn = (currentUser as any)?.metadata?.lastSignInTime;
      const fallbackSignInMs = rawLastSignIn ? Date.parse(rawLastSignIn) : null;
      const status = getLoginExpiryStatus({
        email: currentUser.email,
        fallbackSignInTimeMs: Number.isNaN(fallbackSignInMs as number) ? null : fallbackSignInMs,
      });
      if (status.isExpired) {
        perform24HourAutoLogout(currentUser.email);
      }
    };

    verify24HourWindow();
    const expiryTicker = setInterval(verify24HourWindow, 30 * 1000);
    const onVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        verify24HourWindow();
      }
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    return () => {
      clearInterval(expiryTicker);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [currentUser, perform24HourAutoLogout]);

  // Handle browser popstate for back button
  useEffect(() => {
    const handlePopState = () => {
      if (activeScreen === 'search' || activeScreen === 'analytics') {
        setActiveScreen('home');
        setActiveVillageKey('');
        localStorage.removeItem('voterAppSavedState');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activeScreen]);

  const handleSelectVillage = (village: string) => {
    const list = villagesData[village] || [];
    setSearchTitle(village);
    setActiveVillageKey(village);
    setCurrentVoters(list);
    setSavedSearch({
      serial: '',
      name: '',
      father: '',
      mother: '',
      dob: '',
      profession: '',
      gender: '',
    });
    setActiveScreen('search');
    window.history.pushState({ screen: 'search', village }, 'Search', '#search');

    const state: SavedAppState = {
      activeVillage: village,
      search: { serial: '', name: '', father: '', mother: '', dob: '', profession: '', gender: '' },
      settings: savedSettings,
    };
    localStorage.setItem('voterAppSavedState', JSON.stringify(state));
  };

  const handleOpenGlobalSearch = () => {
    const allList = Object.values(villagesData).flat();
    if (allList.length === 0) {
      showToast('দুঃখিত, এখনো কোনো গ্রামের তথ্য যুক্ত করা হয়নি!');
      return;
    }
    setSearchTitle('সকল গ্রাম');
    setActiveVillageKey('all');
    setCurrentVoters(allList);
    setSavedSearch({
      serial: '',
      name: '',
      father: '',
      mother: '',
      dob: '',
      profession: '',
      gender: '',
    });
    setActiveScreen('search');
    window.history.pushState({ screen: 'search', village: 'all' }, 'Search', '#search');

    const state: SavedAppState = {
      activeVillage: 'all',
      search: { serial: '', name: '', father: '', mother: '', dob: '', profession: '', gender: '' },
      settings: savedSettings,
    };
    localStorage.setItem('voterAppSavedState', JSON.stringify(state));
  };

  const handleOpenAnalytics = (village?: string) => {
    setAnalyticsVillage(village || 'all');
    setActiveScreen('analytics');
    window.history.pushState({ screen: 'analytics', village: village || 'all' }, 'Analytics', '#analytics');
  };

  const handleBackToHome = () => {
    setActiveScreen('home');
    setActiveVillageKey('');
    localStorage.removeItem('voterAppSavedState');
    if (window.location.hash) {
      window.history.replaceState({ screen: 'home' }, 'Home', window.location.pathname);
    }
  };

  const handleDockNavigate = (screen: 'home' | 'search' | 'analytics') => {
    if (screen === 'home') {
      handleBackToHome();
    } else if (screen === 'search') {
      if (activeVillageKey) {
        setActiveScreen('search');
      } else {
        handleOpenGlobalSearch();
      }
    } else if (screen === 'analytics') {
      handleOpenAnalytics(activeVillageKey || 'all');
    }
  };

  const handleStateChange = (search: AppSearchFilters, settings: AppSettings) => {
    setSavedSearch(search);
    setSavedSettings(settings);
    if (activeVillageKey) {
      const state: SavedAppState = {
        activeVillage: activeVillageKey,
        search,
        settings,
      };
      localStorage.setItem('voterAppSavedState', JSON.stringify(state));
    }
  };

  const executeLogout = async () => {
    setIsLoggingOut(true);
    // Unsubscribe from session listener and stop heartbeat
    if (sessionListenerUnsubRef.current) {
      sessionListenerUnsubRef.current();
      sessionListenerUnsubRef.current = null;
    }
    if (sessionIntervalRef.current) {
      clearInterval(sessionIntervalRef.current);
      sessionIntervalRef.current = null;
    }

    const email = currentUser?.email;
    const sessionId = localStorage.getItem('voter_device_session_id');

    clearLoginTimestamp();
    localStorage.removeItem('voter_device_session_id');
    localStorage.removeItem('voterAppSavedState');

    if (email && sessionId) {
      try {
        await cloudEndSession(sessionId, email, 'logout');
      } catch (e) {}

      try {
        clientEndSession(sessionId, email, 'logout');
      } catch (e) {}

      try {
        await fetch('/api/session/logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, sessionId }),
        });
      } catch (e) {}
    }

    try {
      await signOut(auth);
    } catch (e) {
      console.warn('Sign out error:', e);
    }

    setIsLoggingOut(false);
    setIsLogoutOpen(false);
    setIsAnotherDeviceOpen(false);
    setLoginAlert(null); // Clear any old login alerts
    setCurrentUser(null);
    setActiveScreen('home');
  };

  const handleKickedRedirect = () => {
    if (sessionListenerUnsubRef.current) {
      sessionListenerUnsubRef.current();
      sessionListenerUnsubRef.current = null;
    }
    if (sessionIntervalRef.current) {
      clearInterval(sessionIntervalRef.current);
      sessionIntervalRef.current = null;
    }
    setIsAnotherDeviceOpen(false);
    clearLoginTimestamp();
    localStorage.removeItem('voter_device_session_id');
    localStorage.removeItem('voterAppSavedState');
    signOut(auth).catch(() => {});
    setCurrentUser(null);
    setActiveScreen('home');
    setLoginAlert({
      text: '⚠️ আপনার অ্যাকাউন্টটি অন্য একটি মোবাইলে লগইন করা হয়েছে! এক সাথে কেবল একটি মোবাইলেই ব্যবহার করা যাবে, তাই এই ডিভাইসটি স্বয়ংক্রিয়ভাবে লগআউট করা হয়েছে।',
      isError: true,
    });
  };

  // Auth checking loading screen
  if (isAuthChecking) {
    return <LoadingScreen statusText={authStatusText} />;
  }

  // Login view if not authenticated
  if (!currentUser) {
    return (
      <>
        <AppUpdateBanner globalAutoUpdateEnabled={appConfig.autoUpdateEnabled !== false} />
        <LoginScreen
          initialMessage={loginAlert}
          onLoginSuccess={async (email) => {
            setLoginAlert(null);
            recordSuccessfulLoginTimestamp(email);
            if (Object.keys(villagesData).length === 0) {
              await loadVillages();
            }
            setCurrentUser({ email } as any);
          }}
        />
      </>
    );
  }

  // Maintenance lock screen for non-admin users when enabled remotely by admin
  if (appConfig.maintenanceMode && !isAdmin) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white max-w-md w-full rounded-3xl shadow-xl border border-amber-200 p-7 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center text-3xl mx-auto">
            🔧
          </div>
          <h2 className="text-xl font-black text-slate-900">অ্যাপ রক্ষণাবেক্ষণ মোড চালু</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            {appConfig.maintenanceMessage || 'সিস্টেম রক্ষণাবেক্ষণের কাজ চলছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।'}
          </p>
          <div className="text-xs text-slate-400">লগইন: {currentUser.email}</div>
          <button
            type="button"
            onClick={executeLogout}
            className="w-full py-3 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-bold cursor-pointer transition"
          >
            🚪 লগআউট করুন
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-[#F0F3F8] flex flex-col justify-start text-slate-800 antialiased selection:bg-indigo-500 selection:text-white">
      {/* In-App APK Auto Update Notification Banner */}
      <AppUpdateBanner globalAutoUpdateEnabled={appConfig.autoUpdateEnabled !== false} />

      {/* Global Admin Broadcast Announcement Banner */}
      {appConfig.announcementEnabled && appConfig.announcementText?.trim() && (
        <div
          role="region"
          aria-label="অ্যাডমিন ঘোষণা"
          className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 text-white px-4 py-2 text-xs font-bold text-center shadow-sm flex items-center justify-center gap-2"
        >
          <span>📢</span>
          <span>{appConfig.announcementText}</span>
        </div>
      )}

      {/* Responsive Viewport Container: Fits mobile perfectly & expands beautifully on PC */}
      <div className="w-full max-w-6xl mx-auto px-2.5 sm:px-6 lg:px-8 py-3 sm:py-6 flex-1 flex flex-col">
        {/* Main Content Viewport */}
        <main className="flex-1 pb-20 sm:pb-24">
          {activeScreen === 'home' && (
            <HomeScreen
              userEmail={currentUser.email}
              villagesData={villagesData}
              onSelectVillage={handleSelectVillage}
              onOpenUpdateModal={() => window.dispatchEvent(new Event('voter_open_update_modal'))}
              onLogoutClick={() => setIsLogoutOpen(true)}
            />
          )}

          {activeScreen === 'search' && (
            <SearchScreen
              villageTitle={searchTitle}
              villageKey={activeVillageKey}
              voters={currentVoters}
              initialSearch={savedSearch}
              initialSettings={savedSettings}
              onBack={handleBackToHome}
              onOpenSlipModal={handleOpenSlipModal}
              showToast={showToast}
              onStateChange={handleStateChange}
            />
          )}

          {activeScreen === 'analytics' && (
            <AnalyticsScreen
              villagesData={villagesData}
              initialVillage={analyticsVillage}
              onNavigateHome={handleBackToHome}
              onNavigateSearch={(village) => {
                if (village && villagesData[village]) {
                  handleSelectVillage(village);
                } else {
                  handleOpenGlobalSearch();
                }
              }}
            />
          )}
        </main>
      </div>

      {/* Floating Bottom Navigation Bar */}
      <NavigationDock
        activeScreen={activeScreen}
        onNavigate={handleDockNavigate}
        onOpenSlipModal={() => handleOpenSlipModal(null)}
        isAdmin={isAdmin}
        onOpenAdminPanel={() => setIsAdminPanelOpen(true)}
        onLogoutClick={() => setIsLogoutOpen(true)}
      />

      {/* Logout Confirmation Modal */}
      <LogoutModal
        isOpen={isLogoutOpen}
          isLoading={isLoggingOut}
          onClose={() => setIsLogoutOpen(false)}
          onConfirm={executeLogout}
        />

        {/* Another Device Logged In Modal */}
        <AnotherDeviceModal
          isOpen={isAnotherDeviceOpen}
          onRedirect={handleKickedRedirect}
        />

        {/* Voter Slip Maker & Print Modal */}
        <VoterSlipModal
          isOpen={isSlipModalOpen}
          onClose={() => setIsSlipModalOpen(false)}
          voter={slipModalVoter}
          allVillages={villagesData}
        />

        {/* Super Admin Dashboard Modal (Protected: Only rendered/accessible for Admins) */}
        {isAdmin && (
          <AdminPanelModal
            isOpen={isAdminPanelOpen}
            onClose={() => setIsAdminPanelOpen(false)}
            currentUserEmail={currentUser.email || ''}
          />
        )}

        {/* Toast Notification */}
        <Toast message={toastMessage} />

        {/* PWA In-App Install Prompt Banner */}
        <InstallPwaBanner />
      </div>
  );
};
