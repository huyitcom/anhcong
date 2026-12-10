import { useState, useEffect } from 'react';
import Landing from './components/Landing';
import Gallery from './components/Gallery';
import LocalFilter from './components/LocalFilter';
import AdminDashboard from './components/AdminDashboard';
import CreditTopupModal from './components/CreditTopupModal';
import VIPAccessModal, { VIPModalStep } from './components/VIPAccessModal';
import { auth, UserProfile, db, syncUserCreditsWithServer } from './firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';

export default function App() {
  const [folderId, setFolderId] = useState<string | null>(null);
  const [showFilter, setShowFilter] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [showTopupModal, setShowTopupModal] = useState(false);
  const [initialFileList, setInitialFileList] = useState('');
  const [userProfile, setUserProfile] = useState<UserProfile | null>(() => {
    try {
      localStorage.removeItem('photobook_custom_firebase_config');
      localStorage.removeItem('photobook_saved_accounts');
    } catch (e) {}

    const saved = localStorage.getItem('photobook_local_user');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (!parsed?.uid || typeof parsed !== 'object') {
          localStorage.removeItem('photobook_local_user');
          return null;
        }
        if (parsed.email === 'huyitcom@gmail.com' || parsed.email?.includes('huyitcom')) {
          parsed.role = 'admin';
        }
        if (typeof parsed.credits !== 'number') {
          parsed.credits = parsed.role === 'admin' ? 25 : 3;
        }
        return parsed;
      } catch (e) {
        localStorage.removeItem('photobook_local_user');
        return null;
      }
    }
    return null;
  });
  const [pendingFileList, setPendingFileList] = useState('');
  const [vipModalStep, setVipModalStep] = useState<VIPModalStep>('closed');
  const [impersonatedUser, setImpersonatedUser] = useState<UserProfile | null>(() => {
    try {
      const raw = sessionStorage.getItem('photobook_admin_view_as_user');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.uid) return parsed;
      }
    } catch {}
    return null;
  });

  const isRealAdmin =
    userProfile?.role === 'admin' ||
    userProfile?.email === 'huyitcom@gmail.com' ||
    Boolean(userProfile?.email?.includes('huyitcom'));

  const handleStartImpersonation = (target: UserProfile | null) => {
    setImpersonatedUser(target);
    try {
      if (target) {
        sessionStorage.setItem('photobook_admin_view_as_user', JSON.stringify(target));
      } else {
        sessionStorage.removeItem('photobook_admin_view_as_user');
      }
    } catch {}
  };

  const effectiveUserProfile: UserProfile | null =
    isRealAdmin && impersonatedUser ? impersonatedUser : userProfile;

  const updateUserProfile = (profile: UserProfile | null) => {
    // If Admin is currently impersonating another user and a child component updates profile state
    if (isRealAdmin && impersonatedUser && profile && profile.uid === impersonatedUser.uid) {
      handleStartImpersonation(profile);
      return;
    }
    // If logging out while impersonating, just exit impersonation instead of logging out Admin
    if (isRealAdmin && impersonatedUser && profile === null) {
      handleStartImpersonation(null);
      return;
    }
    setUserProfile(profile);
    if (profile) {
      localStorage.setItem('photobook_local_user', JSON.stringify(profile));
    } else {
      localStorage.removeItem('photobook_local_user');
      handleStartImpersonation(null);
    }
  };

  // Sync existing user with server on initial load and when modals close/open
  useEffect(() => {
    if (userProfile?.uid) {
      syncUserCreditsWithServer(userProfile).then((synced) => {
        setUserProfile(synced);
        localStorage.setItem('photobook_local_user', JSON.stringify(synced));
      });
    }
  }, [userProfile?.uid, showTopupModal, showAdmin]);

  // Real-time Firestore listener on current user document (only when authenticated with Firebase Auth)
  useEffect(() => {
    if (!db || !userProfile?.uid) return;
    // Only attach direct Firestore listener if Firebase Auth session matches the UID
    if (!auth?.currentUser || auth.currentUser.uid !== userProfile.uid) return;

    try {
      const unsub = onSnapshot(
        doc(db, 'users', userProfile.uid),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (typeof data.credits === 'number' || data.role) {
              setUserProfile((prev) => {
                if (!prev) return prev;
                const next: UserProfile = {
                  ...prev,
                  credits: typeof data.credits === 'number' ? data.credits : prev.credits,
                  renderCount: typeof data.renderCount === 'number' ? data.renderCount : prev.renderCount,
                  role:
                    prev.email === 'huyitcom@gmail.com' || prev.email?.includes('huyitcom')
                      ? 'admin'
                      : data.role || prev.role,
                };
                localStorage.setItem('photobook_local_user', JSON.stringify(next));
                return next;
              });
            }
          }
        },
        () => {
          // Silently ignore permission-denied errors; server API sync handles credit state
        }
      );
      return () => unsub();
    } catch {}
  }, [userProfile?.uid]);

  useEffect(() => {
    if (!auth) return;

    try {
      const unsubscribe = onAuthStateChanged(auth, async (user) => {
        if (user) {
          try {
            const isOwnerAdmin =
              user.email === 'huyitcom@gmail.com' || Boolean(user.email?.includes('huyitcom'));
            let role: 'user' | 'vip' | 'admin' = isOwnerAdmin ? 'admin' : 'user';

            let profile: UserProfile = {
              uid: user.uid,
              email: user.email,
              displayName: user.displayName || user.email?.split('@')[0] || 'Tài khoản Google',
              photoURL: user.photoURL,
              role,
              credits: isOwnerAdmin ? 25 : 3,
              renderCount: 0,
            };

            if (db) {
              const userDoc = await getDoc(doc(db, 'users', user.uid));
              if (userDoc.exists()) {
                const data = userDoc.data();
                profile = {
                  ...profile,
                  ...data,
                  uid: user.uid,
                  email: user.email,
                  displayName: user.displayName || data.displayName,
                  photoURL: user.photoURL || data.photoURL,
                  role: isOwnerAdmin ? 'admin' : (data.role || role),
                  credits: typeof data.credits === 'number' ? data.credits : profile.credits,
                  renderCount: typeof data.renderCount === 'number' ? data.renderCount : 0,
                } as UserProfile;
              }
            }
            profile = await syncUserCreditsWithServer(profile);
            setUserProfile(profile);
            localStorage.setItem('photobook_local_user', JSON.stringify(profile));
          } catch (error) {
            console.warn("Could not fetch user profile from Firestore:", error);
          }
        } else {
          const currentLocal = localStorage.getItem('photobook_local_user');
          if (currentLocal) {
            try {
              const parsed = JSON.parse(currentLocal);
              if (parsed?.uid && !parsed.uid.startsWith('usr_')) {
                setUserProfile(null);
                localStorage.removeItem('photobook_local_user');
              }
            } catch (e) {}
          }
        }
      });

      return () => unsubscribe();
    } catch (e) {
      console.warn("Auth state listener error:", e);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const folder = params.get('folder');
    const admin = params.get('admin');
    const topup = params.get('topup');

    if (admin === 'true' || admin === '1' || params.has('admin')) {
      setShowAdmin(true);
    }
    if (topup === 'success' || topup === 'open') {
      setShowTopupModal(true);
    }
    if (folder) {
      setFolderId(folder);
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const admin = params.get('admin');
      if (admin === 'true' || admin === '1' || params.has('admin')) {
        setShowAdmin(true);
      } else {
        setShowAdmin(false);
        const folder = params.get('folder');
        setFolderId(folder || null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleStart = (id: string) => {
    window.history.pushState({}, '', `?folder=${id}`);
    setFolderId(id);
  };

  const handleBack = () => {
    window.history.pushState({}, '', '/');
    setFolderId(null);
    setShowFilter(false);
    setShowAdmin(false);
  };

  const handleOpenFilter = (fileList = '') => {
    setInitialFileList(fileList);
    setShowFilter(true);
  };

  const handleRequestOpenFilter = (fileList = '') => {
    setPendingFileList(fileList);
    if (!effectiveUserProfile) {
      setVipModalStep('login_required');
      return;
    }
    if (effectiveUserProfile.role === 'vip' || effectiveUserProfile.role === 'admin') {
      handleOpenFilter(fileList);
      return;
    }
    setVipModalStep('customer_check');
  };

  const handleGrantAccess = () => {
    handleOpenFilter(pendingFileList);
  };

  const handleCloseFilter = () => {
    setShowFilter(false);
  };

  return (
    <div className="min-h-screen bg-sky-50 font-sans text-slate-900 flex flex-col">
      {/* Top Banner when Admin is viewing as a specific user */}
      {isRealAdmin && impersonatedUser && (
        <div className="sticky top-0 z-50 bg-gradient-to-r from-indigo-950 via-purple-950 to-slate-950 border-b border-amber-500/40 text-white px-4 py-2 shadow-lg flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 font-black text-[10px] uppercase tracking-wider">
              Chế độ Admin Xem Thử
            </span>
            <span className="text-slate-300">Đang xem giao diện & dữ liệu dưới góc nhìn của:</span>
            <span className="font-extrabold text-amber-300">
              {impersonatedUser.displayName || 'Thành viên'} ({impersonatedUser.email})
            </span>
            <span className="px-2 py-0.5 rounded-md bg-white/10 text-sky-300 font-bold text-[10px] uppercase">
              {impersonatedUser.role?.toUpperCase()} • {impersonatedUser.credits ?? 0} lượt
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdmin(true)}
              className="px-2.5 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 border border-indigo-400/40 text-white font-bold transition cursor-pointer"
            >
              Đổi thành viên khác
            </button>
            <button
              type="button"
              onClick={() => handleStartImpersonation(null)}
              className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black transition cursor-pointer shadow"
            >
              Thoát chế độ xem thử (Về Admin)
            </button>
          </div>
        </div>
      )}

      {showFilter ? (
        <LocalFilter onBack={handleCloseFilter} initialFileList={initialFileList} />
      ) : folderId ? (
        <Gallery 
          folderId={folderId} 
          onBack={handleBack} 
          onOpenFilter={handleRequestOpenFilter}
          userProfile={effectiveUserProfile}
          setUserProfile={updateUserProfile}
          onOpenVIPModal={() => {
            if (!effectiveUserProfile) {
              setVipModalStep('login_required');
            } else {
              setShowTopupModal(true);
            }
          }}
          onOpenTopupModal={() => setShowTopupModal(true)}
          onOpenAdmin={() => setShowAdmin(true)}
        />
      ) : (
        <Landing 
          onStart={handleStart} 
          onOpenFilter={() => handleRequestOpenFilter('')} 
          userProfile={effectiveUserProfile}
          setUserProfile={updateUserProfile}
          onOpenTopupModal={() => setShowTopupModal(true)}
          onOpenAdmin={() => setShowAdmin(true)}
        />
      )}

      {/* PayOS VietQR Credit Top-up Modal */}
      <CreditTopupModal
        isOpen={showTopupModal}
        onClose={() => setShowTopupModal(false)}
        userProfile={effectiveUserProfile}
        onUpdateUserProfile={updateUserProfile}
        onOpenAuthModal={() => setVipModalStep('login_required')}
      />

      {/* Admin Dashboard Modal */}
      {showAdmin && (
        <AdminDashboard
          onBack={() => {
            setShowAdmin(false);
            const params = new URLSearchParams(window.location.search);
            if (params.get('admin') === 'true') {
              params.delete('admin');
              const qs = params.toString();
              window.history.pushState({}, '', qs ? `?${qs}` : '/');
            }
          }}
          currentUser={userProfile}
          onUpdateCurrentUser={(updated) => {
            setUserProfile(updated);
            localStorage.setItem('photobook_local_user', JSON.stringify(updated));
          }}
          impersonatedUser={impersonatedUser}
          onImpersonateUser={(target) => {
            handleStartImpersonation(target);
            setShowAdmin(false);
            const params = new URLSearchParams(window.location.search);
            if (params.get('admin') === 'true') {
              params.delete('admin');
              const qs = params.toString();
              window.history.pushState({}, '', qs ? `?${qs}` : '/');
            }
          }}
        />
      )}

      <VIPAccessModal
        step={vipModalStep}
        onClose={() => setVipModalStep('closed')}
        userProfile={effectiveUserProfile}
        setUserProfile={updateUserProfile}
        onGrantAccess={handleGrantAccess}
      />
    </div>
  );
}

