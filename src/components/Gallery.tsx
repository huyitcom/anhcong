import { useState, useEffect, useRef } from 'react';
import { 
  Camera, 
  Heart, 
  Download, 
  Image as ImageIcon, 
  Loader2, 
  ArrowLeft, 
  Link as LinkIcon, 
  FolderSync, 
  ChevronLeft, 
  ChevronRight, 
  ZoomIn, 
  ZoomOut, 
  Maximize, 
  X,
  PenTool,
  FileText,
  Crown,
  Sparkles,
  LogIn,
  QrCode,
  ScanLine,
  LayoutGrid,
  FolderDown,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import JSZip from 'jszip';
import type { DriveFile, StrokeAnnotation, AlbumAnnotations } from '../types';
import { db, auth, UserProfile, signInWithGoogle, updateLinkStats } from '../firebase';
import { doc, getDoc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import PhotoAnnotationCanvas from './PhotoAnnotationCanvas';
import AuthModal from './AuthModal';
import UserProfileModal from './UserProfileModal';
import HandwrittenScannerModal from './HandwrittenScannerModal';

export default function Gallery({ 
  folderId, 
  onBack, 
  onOpenFilter,
  userProfile,
  setUserProfile,
  onOpenVIPModal,
  onOpenTopupModal,
  onOpenAdmin,
}: { 
  folderId: string; 
  onBack: () => void; 
  onOpenFilter: (text: string) => void;
  userProfile?: UserProfile | null;
  setUserProfile?: (profile: UserProfile | null) => void;
  onOpenVIPModal?: () => void;
  onOpenTopupModal?: () => void;
  onOpenAdmin?: () => void;
}) {
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [annotations, setAnnotations] = useState<AlbumAnnotations>({});
  const [retouchedImages, setRetouchedImages] = useState<Record<string, string>>({});
  const [syncStatus, setSyncStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [copied, setCopied] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'selected' | 'unselected' | 'annotated'>('all');
  const [sortMode, setSortMode] = useState<'name-asc' | 'name-desc' | 'date-asc' | 'date-desc'>('name-asc');
  const [columnsPerRow, setColumnsPerRow] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('smartpix_gallery_columns'));
      if (saved >= 2 && saved <= 8) return saved;
    } catch {}
    if (typeof window !== 'undefined') {
      if (window.innerWidth < 640) return 2;
      if (window.innerWidth < 1024) return 3;
      if (window.innerWidth < 1280) return 4;
    }
    return 5;
  });
  const [viewingIndex, setViewingIndex] = useState<number | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [isDrawingMode, setIsDrawingMode] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showHandwrittenModal, setShowHandwrittenModal] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [bulkDownloadState, setBulkDownloadState] = useState<{
    phase: 'downloading' | 'zipping' | 'done' | 'error';
    completed: number;
    total: number;
    failedCount: number;
    currentFileName: string;
    zipProgress: number;
    errorMessage?: string;
  } | null>(null);
  const bulkDownloadAbortRef = useRef<AbortController | null>(null);
  const lastLocalUpdateRef = useRef<number>(0);

  const handleSetColumns = (cols: number) => {
    setColumnsPerRow(cols);
    try {
      localStorage.setItem('smartpix_gallery_columns', String(cols));
    } catch {}
  };

  const gridColsClassMap: Record<number, string> = {
    2: 'grid-cols-2',
    3: 'grid-cols-3',
    4: 'grid-cols-4',
    5: 'grid-cols-5',
    6: 'grid-cols-6',
    7: 'grid-cols-7',
    8: 'grid-cols-8',
  };
  const isDenseGrid = columnsPerRow >= 6;

  const handleDirectGoogleLogin = async () => {
    setGoogleLoading(true);
    try {
      const profile = await signInWithGoogle();
      if (setUserProfile) setUserProfile(profile);
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setShowAuthModal(true);
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const isVIP = userProfile?.role === 'vip' || userProfile?.role === 'admin';

  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/?folder=${folderId}` : '';

  const handleCopyLink = () => {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // LocalStorage instant backup key for this folder
  const localCacheKey = `photobook_album_${folderId}`;

  const saveToLocalBackup = (updated: {
    selectedIds?: string[];
    annotations?: AlbumAnnotations;
    retouched?: Record<string, string>;
    localDirty?: boolean;
  }) => {
    try {
      const existing = localStorage.getItem(localCacheKey);
      const prev = existing ? JSON.parse(existing) : {};
      localStorage.setItem(localCacheKey, JSON.stringify({
        ...prev,
        ...updated,
        updatedAt: Date.now()
      }));
    } catch (e) {
      console.warn("Could not save to localStorage backup:", e);
    }
  };

  const saveToDatabase = async (newSet: Set<string>) => {
    setSyncStatus('saving');
    const arr = Array.from(newSet);
    const nowMs = Date.now();
    lastLocalUpdateRef.current = nowMs;

    const serverPromise = fetch(`/api/albums/${folderId}/selections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selectedIds: arr })
    }).then(async (res) => {
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save to server');
      return true;
    });

    const firestorePromise = (async () => {
      if (!db) throw new Error('Firestore not initialized');
      const albumRef = doc(db, 'albums', folderId);
      await setDoc(albumRef, {
        selectedIds: arr,
        updatedAtMs: nowMs,
        updatedAt: serverTimestamp()
      }, { merge: true });
      const linkRef = doc(db, 'link_history', folderId);
      await setDoc(linkRef, {
        selectedCount: arr.length,
        updatedAt: serverTimestamp()
      }, { merge: true });
      return true;
    })();

    const [serverRes, firestoreRes] = await Promise.allSettled([serverPromise, firestorePromise]);

    if (serverRes.status === 'fulfilled' || firestoreRes.status === 'fulfilled') {
      setSyncStatus('saved');
      saveToLocalBackup({ selectedIds: arr, localDirty: false });
    } else {
      console.error("Save error:", serverRes.reason, firestoreRes.reason);
      setSyncStatus('error');
      saveToLocalBackup({ selectedIds: arr, localDirty: true });
    }
  };

  useEffect(() => {
    // 1. Instant offline cache restore from localStorage so user never sees blank on refresh
    let cachedSelected: string[] = [];
    let cachedAnnotations: AlbumAnnotations = {};
    let cachedRetouched: Record<string, string> = {};
    let isLocalUnsynced = false;

    try {
      const cachedStr = localStorage.getItem(localCacheKey);
      if (cachedStr) {
        const cached = JSON.parse(cachedStr);
        if (cached.selectedIds && Array.isArray(cached.selectedIds)) {
          cachedSelected = cached.selectedIds;
          setSelectedIds(new Set(cachedSelected));
          if (cachedSelected.length > 0) setSyncStatus('saved');
          // Legacy localStorage entries (without localDirty) or interrupted saves (localDirty === true)
          isLocalUnsynced = cachedSelected.length > 0 && cached.localDirty !== false;
        }
        if (cached.annotations && typeof cached.annotations === 'object') {
          cachedAnnotations = cached.annotations;
          setAnnotations(cachedAnnotations);
        }
        if (cached.retouched && typeof cached.retouched === 'object') {
          cachedRetouched = cached.retouched;
          setRetouchedImages(cachedRetouched);
        }
      }
    } catch (e) {
      // ignore
    }

    const fetchFilesAndSelections = async () => {
      setLoading(true);
      setError('');
      try {
        // Fetch files from Drive
        const resFiles = await fetch(`/api/drive/files?folderId=${folderId}`);
        const dataFiles = await resFiles.json();
        if (!resFiles.ok) throw new Error(dataFiles.error || 'Failed to fetch files');
        const fetchedList = dataFiles.files || [];
        setFiles(fetchedList);

        // Update link stats (photo count & last accessed) without altering the creator
        updateLinkStats(folderId, {
          photoCount: fetchedList.length,
        });

        // Fetch saved selections & annotations from Server and Firestore in parallel
        const [serverResult, firestoreResult] = await Promise.allSettled([
          fetch(`/api/albums/${folderId}/selections?t=${Date.now()}`, { cache: 'no-store' }).then(async r => {
            const d = await r.json();
            if (!r.ok) throw new Error(d.error || 'Server error');
            return d;
          }),
          db ? getDoc(doc(db, 'albums', folderId)) : Promise.reject(new Error('No db'))
        ]);

        let serverSelected: string[] = [];
        let serverAnnotations: AlbumAnnotations = {};
        let serverRetouched: Record<string, string> = {};
        if (serverResult.status === 'fulfilled' && serverResult.value) {
          serverSelected = Array.isArray(serverResult.value.selectedIds) ? serverResult.value.selectedIds : [];
          serverAnnotations = serverResult.value.annotations && typeof serverResult.value.annotations === 'object' ? serverResult.value.annotations : {};
          serverRetouched = serverResult.value.retouched && typeof serverResult.value.retouched === 'object' ? serverResult.value.retouched : {};
        }

        let fSelected: string[] = [];
        let fAnnotations: AlbumAnnotations = {};
        let hasFirestoreDoc = false;
        if (firestoreResult.status === 'fulfilled' && firestoreResult.value.exists()) {
          hasFirestoreDoc = true;
          const fData = firestoreResult.value.data() || {};
          fSelected = Array.isArray(fData.selectedIds) ? fData.selectedIds : [];
          fAnnotations = fData.annotations && typeof fData.annotations === 'object' ? fData.annotations : {};
        }

        // Combine cloud state (preferring Firestore if present, merged with server disk)
        const cloudSelected = hasFirestoreDoc
          ? Array.from(new Set([...fSelected, ...serverSelected]))
          : serverSelected;
        const mergedAnnotations: AlbumAnnotations = {
          ...cachedAnnotations,
          ...serverAnnotations,
          ...fAnnotations,
        };
        const mergedRetouched: Record<string, string> = {
          ...cachedRetouched,
          ...serverRetouched,
        };

        let finalSelected: string[];
        let needsCloudPush = false;

        if (isLocalUnsynced) {
          // Local browser has unsynced or legacy localStorage selections (e.g. 60 items locally vs 40 in cloud)
          finalSelected = Array.from(new Set([...cachedSelected, ...cloudSelected]));
          const fSet = new Set(fSelected);
          const sSet = new Set(serverSelected);
          if (
            finalSelected.length !== fSelected.length ||
            finalSelected.length !== serverSelected.length ||
            finalSelected.some(id => !fSet.has(id) || !sSet.has(id))
          ) {
            needsCloudPush = true;
          }
        } else {
          // Local cache was already synced previously -> trust cloud state so unselections on other devices take effect
          finalSelected = (hasFirestoreDoc || serverResult.status === 'fulfilled')
            ? cloudSelected
            : cachedSelected;
          // If Firestore and Server differ, also sync them
          if (hasFirestoreDoc && serverResult.status === 'fulfilled' && fSelected.length !== serverSelected.length) {
            needsCloudPush = true;
          }
        }

        setSelectedIds(new Set(finalSelected));
        setAnnotations(mergedAnnotations);
        setRetouchedImages(mergedRetouched);
        if (finalSelected.length > 0 || Object.keys(mergedAnnotations).length > 0) {
          setSyncStatus('saved');
        }

        saveToLocalBackup({
          selectedIds: finalSelected,
          annotations: mergedAnnotations,
          retouched: mergedRetouched,
          localDirty: false,
        });

        // Push unsynced local selections immediately to Firestore & Server so Admin and other devices see the exact same count
        if (needsCloudPush && finalSelected.length > 0) {
          saveToDatabase(new Set(finalSelected));
        }
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchFilesAndSelections();

    // Real-time listener so Admin and customers see selection changes live across devices
    let unsubscribe: (() => void) | undefined;
    if (db) {
      const albumDocRef = doc(db, 'albums', folderId);
      unsubscribe = onSnapshot(albumDocRef, (snap) => {
        if (!snap.exists()) return;
        // Ignore echo from our own recent local save within 1.5s
        if (Date.now() - lastLocalUpdateRef.current < 1500) return;

        const fData = snap.data() || {};
        if (Array.isArray(fData.selectedIds)) {
          // Check if local browser currently has unsynced offline changes
          let hasUnsyncedLocal = false;
          let localArr: string[] = [];
          try {
            const raw = localStorage.getItem(localCacheKey);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed.localDirty === true && Array.isArray(parsed.selectedIds)) {
                hasUnsyncedLocal = true;
                localArr = parsed.selectedIds;
              }
            }
          } catch {}

          if (hasUnsyncedLocal) {
            const combined = Array.from(new Set([...localArr, ...fData.selectedIds]));
            setSelectedIds(new Set(combined));
            saveToDatabase(new Set(combined));
          } else {
            setSelectedIds(new Set(fData.selectedIds));
            saveToLocalBackup({
              selectedIds: fData.selectedIds,
              localDirty: false,
            });
            if (fData.selectedIds.length > 0) {
              setSyncStatus('saved');
            }
          }
        }
        if (fData.annotations && typeof fData.annotations === 'object') {
          setAnnotations(prev => ({ ...prev, ...fData.annotations }));
        }
      });
    }

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [folderId]);

  const toggleSelect = async (id: string) => {
    setSelectedIds(prev => {
      const newSet = new Set<string>(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      
      const arr = Array.from(newSet);
      saveToLocalBackup({ selectedIds: arr, localDirty: true });
      saveToDatabase(newSet);
      return newSet;
    });
  };

  const handleApplyHandwrittenSelections = (newSet: Set<string>) => {
    setSelectedIds(newSet);
    const arr = Array.from(newSet);
    saveToLocalBackup({ selectedIds: arr, localDirty: true });
    saveToDatabase(newSet);
    if (newSet.size > 0) {
      setFilterMode('selected');
    }
  };

  // Save annotations for a specific file across 3 tiers (LocalStorage, Server Disk, and Firestore)
  const handleSaveFileAnnotations = async (fileId: string, newAnnotations: StrokeAnnotation[]) => {
    let nextState: AlbumAnnotations = {};
    setAnnotations(prev => {
      const next = { ...prev };
      if (newAnnotations.length === 0) {
        delete next[fileId];
      } else {
        next[fileId] = newAnnotations;
      }
      nextState = next;
      return next;
    });

    // 1. Instant client-side persistence in LocalStorage
    saveToLocalBackup({ annotations: nextState });
    setSyncStatus('saving');

    try {
      // 2. Persistent Server Disk API (/data/albums/{folderId}.json)
      const res = await fetch(`/api/albums/${folderId}/annotations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileId, fileAnnotations: newAnnotations })
      });

      if (res.ok) {
        setSyncStatus('saved');
      } else {
        setSyncStatus('error');
      }

      // 3. Direct Firestore Client Sync (works for both customers and studio owners)
      if (db) {
        try {
          const annotatedCount = Object.values(nextState).filter(
            (items) => Array.isArray(items) && items.length > 0
          ).length;
          const albumRef = doc(db, 'albums', folderId);
          await setDoc(albumRef, {
            annotations: nextState,
            updatedAtMs: Date.now(),
            updatedAt: serverTimestamp()
          }, { merge: true });
          const linkRef = doc(db, 'link_history', folderId);
          await setDoc(linkRef, {
            annotatedCount,
            updatedAt: serverTimestamp()
          }, { merge: true });
        } catch {
          // Handled by server /api/albums persistence
        }
      }
    } catch (err) {
      console.error("Save annotations error:", err);
      setSyncStatus('error');
    }
  };

  // Save retouched image for a specific file across 3 tiers
  const handleSaveRetouchedImage = async (fileId: string, retouchedUrl: string) => {
    let nextRetouched: Record<string, string> = {};
    setRetouchedImages(prev => {
      const next = { ...prev, [fileId]: retouchedUrl };
      nextRetouched = next;
      return next;
    });

    // 1. LocalStorage
    saveToLocalBackup({ retouched: nextRetouched });

    try {
      // 2. Server Disk API
      await fetch(`/api/albums/${folderId}/retouched`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileId, retouchedImageUrl: retouchedUrl })
      });

      // 3. Firestore (when authenticated with Firebase Auth)
      if (db && auth?.currentUser) {
        try {
          const albumRef = doc(db, 'albums', folderId);
          await setDoc(albumRef, {
            retouched: nextRetouched,
            updatedAt: serverTimestamp()
          }, { merge: true });
        } catch {
          // Handled by server /api/albums persistence
        }
      }
    } catch (err) {
      console.warn("Save retouched image error:", err);
    }
  };

  const handleDownload = () => {
    if (selectedIds.size === 0) return;
    
    const selectedFiles = files
      .filter(f => selectedIds.has(f.id))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    const text = selectedFiles.map(f => f.name).join('\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `danh-sach-anh-chon-${folderId.slice(0, 6)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCancelBulkDownload = () => {
    if (bulkDownloadAbortRef.current) {
      bulkDownloadAbortRef.current.abort();
      bulkDownloadAbortRef.current = null;
    }
    setBulkDownloadState(null);
  };

  const handleDownloadSelectedPhotos = async () => {
    if (selectedIds.size === 0) return;
    if (bulkDownloadState && (bulkDownloadState.phase === 'downloading' || bulkDownloadState.phase === 'zipping')) {
      return;
    }

    const selectedFiles = files
      .filter((f) => selectedIds.has(f.id))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

    if (selectedFiles.length === 0) return;

    const abortController = new AbortController();
    bulkDownloadAbortRef.current = abortController;

    setBulkDownloadState({
      phase: 'downloading',
      completed: 0,
      total: selectedFiles.length,
      failedCount: 0,
      currentFileName: selectedFiles[0].name,
      zipProgress: 0,
    });

    const zip = new JSZip();
    const usedNames = new Map<string, number>();

    const getUniqueFileName = (rawName: string) => {
      const sanitized = (rawName || 'photo.jpg').replace(/[\\/:*?"<>|]/g, '_').trim() || 'photo.jpg';
      const lower = sanitized.toLowerCase();
      const count = usedNames.get(lower) || 0;
      usedNames.set(lower, count + 1);
      if (count === 0) return sanitized;
      const dotIdx = sanitized.lastIndexOf('.');
      if (dotIdx > 0) {
        return `${sanitized.slice(0, dotIdx)} (${count + 1})${sanitized.slice(dotIdx)}`;
      }
      return `${sanitized} (${count + 1})`;
    };

    const fetchPhotoBlob = async (file: DriveFile): Promise<Blob | null> => {
      const urls: string[] = [
        `/api/drive/download/${encodeURIComponent(file.id)}`,
        `/api/drive/download/${encodeURIComponent(file.id)}?fallback=1`,
      ];
      if (file.thumbnailLink) {
        const hiResThumb = file.thumbnailLink.replace(/=s\d+[^&]*/, '=s2400');
        urls.push(`/api/proxy-image?url=${encodeURIComponent(hiResThumb)}`);
      }

      for (const url of urls) {
        if (abortController.signal.aborted) return null;
        try {
          const resp = await fetch(url, { signal: abortController.signal });
          if (!resp.ok) continue;
          const ct = (resp.headers.get('content-type') || '').toLowerCase();
          if (ct.includes('text/html') || ct.includes('application/json')) continue;
          const blob = await resp.blob();
          if (blob.size > 100) return blob;
        } catch (err: any) {
          if (err?.name === 'AbortError') throw err;
        }
      }
      return null;
    };

    let nextIndex = 0;
    let completed = 0;
    let successCount = 0;
    let failedCount = 0;

    const workerCount = Math.min(4, selectedFiles.length);

    try {
      const workers = Array.from({ length: workerCount }, async () => {
        while (nextIndex < selectedFiles.length) {
          if (abortController.signal.aborted) return;
          const file = selectedFiles[nextIndex++];
          setBulkDownloadState((prev) =>
            prev ? { ...prev, currentFileName: file.name } : null
          );

          const blob = await fetchPhotoBlob(file);
          if (abortController.signal.aborted) return;

          if (blob) {
            zip.file(getUniqueFileName(file.name), blob);
            successCount++;
          } else {
            failedCount++;
          }

          completed++;
          setBulkDownloadState((prev) =>
            prev
              ? {
                  ...prev,
                  completed,
                  failedCount,
                }
              : null
          );
        }
      });

      await Promise.all(workers);

      if (abortController.signal.aborted) {
        setBulkDownloadState(null);
        return;
      }

      if (successCount === 0) {
        setBulkDownloadState({
          phase: 'error',
          completed,
          total: selectedFiles.length,
          failedCount,
          currentFileName: '',
          zipProgress: 0,
          errorMessage: 'Không thể tải được ảnh từ Google Drive. Vui lòng kiểm tra quyền chia sẻ của thư mục và thử lại.',
        });
        return;
      }

      setBulkDownloadState((prev) =>
        prev ? { ...prev, phase: 'zipping', zipProgress: 0 } : null
      );

      const zipBlob = await zip.generateAsync(
        { type: 'blob', compression: 'STORE' },
        (metadata) => {
          setBulkDownloadState((prev) =>
            prev ? { ...prev, zipProgress: Math.round(metadata.percent) } : null
          );
        }
      );

      if (abortController.signal.aborted) {
        setBulkDownloadState(null);
        return;
      }

      const zipUrl = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = zipUrl;
      a.download = `anh-da-chon-${folderId.slice(0, 6)}-${successCount}-anh.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(zipUrl), 10000);

      setBulkDownloadState({
        phase: 'done',
        completed: selectedFiles.length,
        total: selectedFiles.length,
        failedCount,
        currentFileName: '',
        zipProgress: 100,
      });

      if (failedCount === 0) {
        setTimeout(() => {
          setBulkDownloadState((prev) => (prev?.phase === 'done' ? null : prev));
        }, 3000);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || abortController.signal.aborted) {
        setBulkDownloadState(null);
        return;
      }
      setBulkDownloadState({
        phase: 'error',
        completed,
        total: selectedFiles.length,
        failedCount,
        currentFileName: '',
        zipProgress: 0,
        errorMessage: err?.message || 'Đã xảy ra lỗi khi nén file ảnh.',
      });
    } finally {
      if (bulkDownloadAbortRef.current === abortController) {
        bulkDownloadAbortRef.current = null;
      }
    }
  };

  // Export summary of all annotations across the album
  const handleExportAllAnnotations = () => {
    const annotatedFiles = files.filter(f => (annotations[f.id]?.length || 0) > 0);
    if (annotatedFiles.length === 0) {
      alert("Chưa có bức ảnh nào được ghi chú chỉnh sửa.");
      return;
    }

    let totalNotes = 0;
    let content = `BẢNG TỔNG HỢP YÊU CẦU CHỈNH SỬA ẢNH - PHOTOBOOK VIETNAM\n`;
    content += `Mã Album: ${folderId}\n`;
    content += `Thời gian xuất: ${new Date().toLocaleString('vi-VN')}\n`;
    content += `Số lượng ảnh có ghi chú: ${annotatedFiles.length} ảnh\n`;
    content += `=========================================================\n\n`;

    annotatedFiles.forEach((file, fIdx) => {
      const fileNotes = annotations[file.id] || [];
      totalNotes += fileNotes.length;
      content += `[ẢNH #${fIdx + 1}] File: ${file.name} (${fileNotes.length} yêu cầu):\n`;
      fileNotes.forEach((anno, nIdx) => {
        content += `   ${nIdx + 1}. [Vị trí #${nIdx + 1}]: ${anno.note}\n`;
      });
      content += `\n---------------------------------------------------------\n\n`;
    });

    content += `Tổng cộng: ${totalNotes} ghi chú cần chỉnh sửa.\n`;
    content += `Photobook Vietnam | Hotline: 0938023079\n`;

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tong-hop-ghi-chu-sua-anh-${folderId.slice(0, 6)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Filtered & sorted files
  const filteredAndSortedFiles = files
    .filter(f => {
      if (filterMode === 'all') return true;
      if (filterMode === 'selected') return selectedIds.has(f.id);
      if (filterMode === 'unselected') return !selectedIds.has(f.id);
      if (filterMode === 'annotated') return (annotations[f.id]?.length || 0) > 0;
      return true;
    })
    .sort((a, b) => {
      if (sortMode === 'name-asc') return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      if (sortMode === 'name-desc') return b.name.localeCompare(a.name, undefined, { numeric: true, sensitivity: 'base' });
      if (sortMode === 'date-asc') {
        const timeA = a.createdTime ? new Date(a.createdTime).getTime() : 0;
        const timeB = b.createdTime ? new Date(b.createdTime).getTime() : 0;
        return timeA - timeB;
      }
      if (sortMode === 'date-desc') {
        const timeA = a.createdTime ? new Date(a.createdTime).getTime() : 0;
        const timeB = b.createdTime ? new Date(b.createdTime).getTime() : 0;
        return timeB - timeA;
      }
      return 0;
    });

  const totalAnnotatedPhotos = files.filter(f => (annotations[f.id]?.length || 0) > 0).length;

  // Keyboard navigation for viewer (disable arrow switching while actively drawing)
  useEffect(() => {
    if (viewingIndex === null) return;
    
    const handleKeyDown = (e: KeyboardEvent) => {
      // Do not navigate with arrows if user is in drawing mode or typing in an input
      if (isDrawingMode) {
        if (e.key === 'Escape') {
          setIsDrawingMode(false);
        }
        return;
      }

      if (e.key === 'ArrowRight' && viewingIndex < filteredAndSortedFiles.length - 1) {
        setViewingIndex(viewingIndex + 1);
        setZoomLevel(1);
      } else if (e.key === 'ArrowLeft' && viewingIndex > 0) {
        setViewingIndex(viewingIndex - 1);
        setZoomLevel(1);
      } else if (e.key === 'Escape') {
        setViewingIndex(null);
        setZoomLevel(1);
        setIsDrawingMode(false);
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewingIndex, filteredAndSortedFiles.length, isDrawingMode]);

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-sky-50">
        <Loader2 className="w-12 h-12 text-sky-500 animate-spin mb-4" />
        <p className="text-sky-400 font-medium text-lg">Đang tải danh sách ảnh...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-sky-50 p-4">
        <div className="bg-white p-10 rounded-3xl shadow-xl text-center max-w-md w-full border border-sky-100">
          <div className="w-20 h-20 bg-sky-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <ImageIcon className="w-10 h-10 text-sky-400" />
          </div>
          <h2 className="text-2xl font-bold text-slate-800 mb-3">Không thể tải ảnh</h2>
          <p className="text-slate-600 mb-8 leading-relaxed">{error}</p>
          <button 
            onClick={onBack}
            className="w-full py-3.5 bg-sky-100 hover:bg-sky-200 text-sky-700 font-bold rounded-xl transition-colors"
          >
            Quay lại
          </button>
        </div>
      </div>
    );
  }

  const currentViewingFile = viewingIndex !== null ? filteredAndSortedFiles[viewingIndex] : null;
  const currentFileAnnotations = currentViewingFile ? (annotations[currentViewingFile.id] || []) : [];

  return (
    <div className="flex flex-col flex-1 bg-sky-50 overflow-hidden relative">
      
      {/* Floating Counter Badge */}
      <div className="fixed right-0 top-1/2 -translate-y-1/2 flex flex-col gap-2 z-40">
        <button
          type="button"
          onClick={() => setFilterMode('selected')}
          className="bg-sky-400 hover:bg-sky-500 text-white px-3 py-3 rounded-l-2xl shadow-lg flex flex-col items-center justify-center font-bold border-l-2 border-y-2 border-white/20 transition-transform active:scale-95 cursor-pointer"
          title="Xem các ảnh đã chọn"
        >
          <span className="text-lg md:text-xl leading-none mb-1">{selectedIds.size}</span>
          <Heart className="w-5 h-5 fill-current text-white" />
        </button>
        {totalAnnotatedPhotos > 0 && (
          <button
            type="button"
            onClick={() => setFilterMode('annotated')}
            className="bg-red-600 hover:bg-red-500 text-white px-3 py-2.5 rounded-l-2xl shadow-lg flex flex-col items-center justify-center font-bold border-l-2 border-y-2 border-white/20 transition-transform active:scale-95 cursor-pointer"
            title="Xem các ảnh có ghi chú sửa"
          >
            <span className="text-sm md:text-base leading-none mb-1">{totalAnnotatedPhotos}</span>
            <PenTool className="w-4 h-4 text-white" />
          </button>
        )}
      </div>
      
      {/* Header */}
      <header className="h-20 bg-white border-b-4 border-sky-100 flex items-center px-4 md:px-8 justify-between shadow-sm z-20 shrink-0">
        <div className="flex items-center gap-3">
          <button 
            onClick={onBack} 
            className="p-2 hover:bg-sky-50 text-slate-400 hover:text-sky-500 rounded-full transition-colors flex items-center gap-2"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div className="w-10 h-10 bg-sky-500 rounded-xl flex items-center justify-center shadow-lg transform rotate-3 hidden sm:flex">
            <Camera className="w-6 h-6 text-white fill-current" />
          </div>
          <h1 className="text-xl md:text-2xl font-black text-slate-800 tracking-tight hidden lg:block">SMART <span className="text-sky-500">PIX</span></h1>
        </div>

        <div className="flex-1 max-w-xl mx-4 md:mx-12">
          <div className="relative flex items-center">
            <div className="absolute left-3 text-slate-400">
              <LinkIcon className="w-4 h-4 md:w-5 md:h-5" />
            </div>
            <input 
              type="text" 
              value={shareUrl} 
              className="w-full pl-9 md:pl-10 pr-24 py-2 md:py-2.5 bg-slate-100 border-2 border-transparent rounded-full text-xs md:text-sm text-slate-500 font-medium outline-none truncate" 
              readOnly 
              onClick={(e) => (e.target as HTMLInputElement).select()}
            />
            <button 
              onClick={handleCopyLink}
              className={`absolute right-1 top-1 bottom-1 px-3 md:px-4 font-bold rounded-full text-xs md:text-sm transition-colors flex items-center gap-1 ${
                copied ? 'bg-green-100 text-green-600' : 'bg-sky-100 hover:bg-sky-200 text-sky-600'
              }`}
            >
              {copied ? 'Đã copy' : 'Copy link'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button 
            onClick={handleDownloadSelectedPhotos}
            disabled={selectedIds.size === 0 || bulkDownloadState?.phase === 'downloading' || bulkDownloadState?.phase === 'zipping'}
            className={`px-3.5 md:px-5 py-2 md:py-2.5 rounded-full font-bold shadow-md flex items-center gap-1.5 text-xs md:text-sm whitespace-nowrap transition-all ${
              selectedIds.size > 0 && bulkDownloadState?.phase !== 'downloading' && bulkDownloadState?.phase !== 'zipping'
                ? 'bg-emerald-500 hover:bg-emerald-600 text-white cursor-pointer' 
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
            title="Tải toàn bộ ảnh đã chọn về máy dưới dạng 1 file ZIP"
          >
            {bulkDownloadState?.phase === 'downloading' || bulkDownloadState?.phase === 'zipping' ? (
              <Loader2 className="w-4 h-4 md:w-5 md:h-5 animate-spin" />
            ) : (
              <FolderDown className="w-4 h-4 md:w-5 md:h-5" />
            )}
            <span className="hidden sm:inline">
              {bulkDownloadState?.phase === 'downloading'
                ? `Đang tải (${bulkDownloadState.completed}/${bulkDownloadState.total})`
                : bulkDownloadState?.phase === 'zipping'
                  ? `Đang nén (${bulkDownloadState.zipProgress}%)`
                  : `Tải ảnh (${selectedIds.size})`}
            </span>
          </button>

          <button 
            onClick={handleDownload}
            disabled={selectedIds.size === 0}
            className={`px-3.5 md:px-5 py-2 md:py-2.5 rounded-full font-bold shadow-md flex items-center gap-1.5 text-xs md:text-sm whitespace-nowrap transition-all ${
              selectedIds.size > 0 
                ? 'bg-sky-500 hover:bg-sky-600 text-white cursor-pointer' 
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
            title="Tải file .txt chứa danh sách tên ảnh đã chọn"
          >
            <Download className="w-4 h-4 md:w-5 md:h-5" />
            <span className="hidden sm:inline">Tải danh sách</span>
          </button>
          
          <button 
            onClick={() => {
              if (selectedIds.size === 0) return;
              const selectedFiles = files
                .filter(f => selectedIds.has(f.id))
                .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
              const text = selectedFiles.map(f => f.name).join(', ');
              onOpenFilter(text);
            }}
            disabled={selectedIds.size === 0}
            className={`px-3.5 md:px-5 py-2 md:py-2.5 rounded-full font-bold shadow-md flex items-center gap-1.5 text-xs md:text-sm whitespace-nowrap transition-all ${
              selectedIds.size > 0 
                ? 'bg-sky-500 hover:bg-sky-600 text-white cursor-pointer' 
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            <FolderSync className="w-4 h-4 md:w-5 md:h-5" />
            <span className="hidden sm:inline">Lọc ảnh</span>
          </button>

          {/* User Profile Pill or Login Button */}
          {userProfile ? (
            <button
              onClick={() => setShowProfileModal(true)}
              className="flex items-center gap-2 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 rounded-full border border-slate-200 transition cursor-pointer text-left"
              title="Quản lý tài khoản & Quyền hạn"
            >
              {userProfile.photoURL ? (
                <img src={userProfile.photoURL} alt="Avatar" className="w-6 h-6 rounded-full" />
              ) : (
                <div className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[11px] ${
                  userProfile.role === 'admin' 
                    ? 'bg-rose-500 text-white' 
                    : userProfile.role === 'vip' 
                      ? 'bg-amber-500 text-white' 
                      : 'bg-sky-500 text-white'
                }`}>
                  {userProfile.displayName?.charAt(0)?.toUpperCase() || userProfile.email?.charAt(0)?.toUpperCase() || 'U'}
                </div>
              )}
              <span className="text-xs font-bold text-slate-700 hidden lg:inline max-w-[120px] truncate">
                {userProfile.displayName || userProfile.email}
              </span>
            </button>
          ) : (
            <button
              onClick={handleDirectGoogleLogin}
              disabled={googleLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 hover:text-sky-600 rounded-full text-xs font-bold border border-slate-200 shadow-2xs transition cursor-pointer disabled:opacity-70"
            >
              {googleLoading ? (
                <Loader2 className="w-3.5 h-3.5 text-sky-500 animate-spin" />
              ) : (
                <LogIn className="w-3.5 h-3.5 text-sky-500" />
              )}
              <span>{googleLoading ? 'Đang mở Google...' : 'Đăng nhập'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Compact Filters & Column Selector */}
      <div className="bg-white border-b-2 border-sky-50 px-3 md:px-6 py-2 flex flex-wrap items-center justify-center gap-2 shrink-0">
        <div className="bg-slate-100 p-0.5 rounded-full flex flex-wrap gap-0.5 shadow-inner justify-center">
          <button 
            onClick={() => setFilterMode('all')}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${filterMode === 'all' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
          >
            Tất cả ảnh ({files.length})
          </button>
          <button 
            onClick={() => setFilterMode('selected')}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${filterMode === 'selected' ? 'bg-sky-500 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
          >
            Đã chọn ({selectedIds.size})
          </button>
          <button 
            onClick={() => setFilterMode('unselected')}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${filterMode === 'unselected' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
          >
            Chưa chọn ({files.length - selectedIds.size})
          </button>
          {totalAnnotatedPhotos > 0 && (
            <button 
              onClick={() => setFilterMode('annotated')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${filterMode === 'annotated' ? 'bg-red-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <PenTool className="w-3 h-3 text-current" />
              Có ghi chú ({totalAnnotatedPhotos})
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-center">
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as any)}
            className="bg-slate-100 text-slate-700 text-[11px] sm:text-xs font-bold px-3 py-1.5 rounded-full outline-none focus:ring-2 focus:ring-sky-200 cursor-pointer shadow-inner border-none"
          >
            <option value="name-asc">Tên (A-Z)</option>
            <option value="name-desc">Tên (Z-A)</option>
            <option value="date-desc">Mới nhất</option>
            <option value="date-asc">Cũ nhất</option>
          </select>

          {/* Photos per row combobox */}
          <div
            className="bg-slate-100 rounded-full flex items-center pl-2.5 pr-1 shadow-inner"
            title="Chọn số lượng ảnh hiển thị trên 1 dòng"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={columnsPerRow}
              onChange={(e) => handleSetColumns(Number(e.target.value))}
              aria-label="Số lượng ảnh trên 1 dòng"
              className="bg-transparent text-slate-700 text-[11px] sm:text-xs font-bold pl-1.5 pr-2 py-1.5 rounded-full outline-none cursor-pointer border-none"
            >
              {[2, 3, 4, 5, 6, 7, 8].map((cols) => (
                <option key={cols} value={cols}>
                  {cols} ảnh/dòng
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowHandwrittenModal(true)}
            className="px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-sm hover:shadow-md flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
            title="Quét danh sách mã ảnh viết tay bằng AI và tự động chọn ảnh"
          >
            <ScanLine className="w-3.5 h-3.5 text-white" />
            <span>Quét DS viết tay</span>
          </button>
        </div>
      </div>

      {/* Grid */}
      <main className="flex-1 p-4 md:p-6 overflow-y-auto">
        {filteredAndSortedFiles.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400">
            <ImageIcon className="w-16 h-16 mb-4 opacity-50" />
            <p className="text-lg font-medium">Không có ảnh nào trong mục này</p>
          </div>
        ) : (
          <div className={`grid ${gridColsClassMap[columnsPerRow] || 'grid-cols-5'} ${isDenseGrid ? 'gap-2.5 md:gap-3.5' : 'gap-4 md:gap-6'} max-w-[1600px] mx-auto pb-4 items-center`}>
            {filteredAndSortedFiles.map((file, index) => {
              const isSelected = selectedIds.has(file.id);
              const thumbUrl = file.thumbnailLink ? file.thumbnailLink.replace(/=s\d+[^&]*/, '=s600') : '';
              const fileNotes = annotations[file.id] || [];
              const hasNotes = fileNotes.length > 0;
              const rawW = file.imageMediaMetadata?.width;
              const rawH = file.imageMediaMetadata?.height;
              const rot = file.imageMediaMetadata?.rotation || 0;
              const isRotated90 = rot === 1 || rot === 3 || rot === 90 || rot === 270;
              const imgWidth = rawW && rawH ? (isRotated90 ? rawH : rawW) : undefined;
              const imgHeight = rawW && rawH ? (isRotated90 ? rawW : rawH) : undefined;
              
              return (
                <div 
                  key={file.id} 
                  className={`relative bg-white transition-all duration-300 cursor-pointer group ${
                    isDenseGrid ? 'p-1.5 rounded-2xl' : 'p-2 rounded-3xl'
                  } ${
                    isSelected 
                      ? `shadow-xl transform scale-[1.02] ${isDenseGrid ? 'border-3' : 'border-4'} border-sky-500` 
                      : hasNotes
                        ? `shadow-lg ${isDenseGrid ? 'border-3' : 'border-4'} border-red-200 hover:border-red-400`
                        : `shadow-md ${isDenseGrid ? 'border-3' : 'border-4'} border-transparent hover:scale-[1.01]`
                  }`}
                  onClick={() => {
                    setViewingIndex(index);
                    setIsDrawingMode(hasNotes);
                  }}
                >
                  <div className={`w-full ${isDenseGrid ? 'rounded-xl' : 'rounded-2xl'} relative overflow-hidden flex items-center justify-center ${!thumbUrl ? 'aspect-[4/3] bg-blue-100' : 'bg-slate-100 min-h-[100px]'}`}>
                    {thumbUrl ? (
                      <img 
                        src={thumbUrl} 
                        alt={file.name} 
                        width={imgWidth}
                        height={imgHeight}
                        loading="lazy"
                        className="w-full h-auto block transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <span className="text-blue-400 font-bold truncate px-4">{file.name}</span>
                    )}
                    
                    <div className={`absolute inset-0 transition-colors pointer-events-none ${isSelected ? 'bg-sky-500/20' : 'bg-gradient-to-t from-black/20 to-transparent opacity-0 group-hover:opacity-100'}`}></div>
                    
                    {/* Note Badge on Thumbnail */}
                    {hasNotes && (
                      <div 
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewingIndex(index);
                          setIsDrawingMode(true);
                        }}
                        className={`absolute top-2 left-2 bg-red-600 hover:bg-red-500 text-white font-bold rounded-full shadow-lg flex items-center gap-1 z-10 transition-transform active:scale-95 border border-white/40 ${
                          isDenseGrid ? 'text-[10px] px-2 py-0.5' : 'text-[11px] px-2.5 py-1'
                        }`}
                        title={`${fileNotes.length} ghi chú chỉnh sửa - Bấm để xem`}
                      >
                        <PenTool className="w-2.5 h-2.5 text-white" />
                        <span>{fileNotes.length} note</span>
                      </div>
                    )}

                    {/* AI Retouched Badge on Thumbnail */}
                    {retouchedImages[file.id] && (
                      <div 
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewingIndex(index);
                        }}
                        className="absolute bottom-2 left-2 bg-gradient-to-r from-purple-600 via-indigo-600 to-sky-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-lg flex items-center gap-1 z-10 border border-white/40"
                        title="Ảnh đã được chỉnh sửa trực tiếp bởi AI"
                      >
                        <Sparkles className="w-2.5 h-2.5 text-amber-300 animate-pulse" />
                        <span>Đã sửa AI</span>
                      </div>
                    )}

                    {/* Selection Heart Button */}
                    <button 
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(file.id);
                      }}
                      title={isSelected ? "Bỏ chọn ảnh" : "Chọn ảnh này"}
                      aria-label={isSelected ? "Bỏ chọn ảnh" : "Chọn ảnh này"}
                      className={`absolute rounded-full flex items-center justify-center transition-all duration-200 transform active:scale-90 z-10 touch-manipulation ${
                        isDenseGrid
                          ? 'top-1.5 right-1.5 w-8 h-8'
                          : 'top-2.5 right-2.5 sm:top-3 sm:right-3 w-11 h-11 sm:w-10 sm:h-10'
                      } ${
                        isSelected 
                          ? 'bg-sky-500 text-white shadow-lg border-2 border-white scale-105' 
                          : 'bg-black/45 hover:bg-black/60 text-white backdrop-blur-md border border-white/30 shadow-md'
                      }`}
                    >
                      <Heart className={`${isDenseGrid ? 'w-4 h-4' : 'w-5 h-5'} ${isSelected ? 'fill-white text-white' : 'text-white stroke-[2.2]'}`} />
                    </button>
                  </div>
                  
                  <div 
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelect(file.id);
                    }}
                    className={`${isDenseGrid ? 'mt-2 px-1 h-5' : 'mt-3 px-1.5 h-6'} flex justify-between items-center cursor-pointer select-none`}
                    title={isSelected ? "Nhấn để bỏ chọn ảnh" : "Nhấn để chọn ảnh"}
                  >
                    {isSelected ? (
                      <div className="flex items-center gap-1.5 w-full min-w-0">
                        <span className={`${isDenseGrid ? 'w-4 h-4' : 'w-5 h-5'} rounded-full bg-sky-500 text-white flex items-center justify-center shrink-0 shadow-sm`}>
                          <Heart className={`${isDenseGrid ? 'w-2.5 h-2.5' : 'w-3 h-3'} fill-white text-white`} />
                        </span>
                        <span className={`${isDenseGrid ? 'text-[11px]' : 'text-xs sm:text-sm'} font-bold text-sky-600 truncate flex-1`}>{file.name}</span>
                      </div>
                    ) : (
                      <>
                        {!isDenseGrid && (
                          <span className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider shrink-0">
                            Chưa chọn
                          </span>
                        )}
                        <span className={`${isDenseGrid ? 'text-[10px] w-full text-center' : 'text-[10px] sm:text-xs max-w-[65%] text-right'} font-bold truncate text-slate-400`}>
                          {file.name}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="h-20 md:h-24 bg-sky-500 border-t-4 border-sky-400 px-4 md:px-10 flex items-center justify-between text-white shadow-2xl z-20 shrink-0">
        <div className="flex items-center gap-4 md:gap-8">
          <div className="flex flex-col">
            <span className="text-sky-100 text-[10px] md:text-xs font-black uppercase tracking-widest">Tổng cộng</span>
            <span className="text-2xl md:text-3xl font-black leading-none">{files.length} <span className="text-xs md:text-sm font-medium opacity-80">ảnh</span></span>
          </div>
          <div className="w-px h-8 md:h-10 bg-sky-400"></div>
          <div className="flex flex-col">
            <span className="text-sky-100 text-[10px] md:text-xs font-black uppercase tracking-widest">Đã chọn</span>
            <span className="text-2xl md:text-3xl font-black leading-none text-white">{selectedIds.size} <span className="text-xs md:text-sm font-medium opacity-80">ảnh</span></span>
          </div>
          {totalAnnotatedPhotos > 0 && (
            <>
              <div className="w-px h-8 md:h-10 bg-sky-400 hidden sm:block"></div>
              <div className="hidden sm:flex flex-col">
                <span className="text-red-200 text-[10px] md:text-xs font-black uppercase tracking-widest">Có ghi chú</span>
                <span className="text-2xl md:text-3xl font-black leading-none text-red-200">{totalAnnotatedPhotos} <span className="text-xs md:text-sm font-medium opacity-80">ảnh</span></span>
              </div>
            </>
          )}
        </div>
        
        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-white/10 rounded-full backdrop-blur-sm text-xs font-medium">
            {syncStatus === 'saving' && <span className="flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Đang lưu máy chủ...</span>}
            {syncStatus === 'saved' && <span className="flex items-center gap-1">✓ Đã đồng bộ máy chủ</span>}
            {syncStatus === 'error' && <span className="flex items-center gap-1 text-red-200">⚠ Lỗi khi lưu</span>}
          </div>
        </div>
      </footer>

      {/* Lightbox Viewer with Red Callout Annotation */}
      {viewingIndex !== null && filteredAndSortedFiles[viewingIndex] && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col">
          {/* Top Bar */}
          <div className="h-16 px-4 flex items-center justify-between text-white/70 absolute top-0 left-0 right-0 z-30 bg-gradient-to-b from-black/80 via-black/40 to-transparent">
            <div className="text-xs sm:text-sm font-medium flex items-center gap-2 text-white">
              <span className="bg-white/20 px-2.5 py-1 rounded-full text-xs font-bold">
                {viewingIndex + 1} / {filteredAndSortedFiles.length}
              </span>
              <span className="hidden sm:inline font-semibold truncate max-w-xs">
                {filteredAndSortedFiles[viewingIndex].name}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {/* Toggle Drawing Mode Button */}
              <button
                onClick={() => {
                  setIsDrawingMode(!isDrawingMode);
                  if (!isDrawingMode) setZoomLevel(1);
                }}
                className={`px-3 py-1.5 rounded-full font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-all shadow-md ${
                  isDrawingMode 
                    ? 'bg-red-600 text-white ring-2 ring-red-400' 
                    : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
                title="Bật/Tắt chế độ vẽ bút đỏ khoanh vùng cần sửa"
              >
                <PenTool className="w-4 h-4" />
                <span>{isDrawingMode ? 'Đang bật vẽ đỏ' : 'Khoanh vùng & Note'}</span>
              </button>

              <button 
                onClick={() => {
                  const file = filteredAndSortedFiles[viewingIndex];
                  if (file.webContentLink) window.open(file.webContentLink, '_blank');
                }}
                className="p-2 hover:text-white transition-colors"
                title="Tải ảnh gốc"
              >
                <Download className="w-5 h-5" />
              </button>

              {!isDrawingMode && (
                <>
                  <button 
                    onClick={() => setZoomLevel(z => Math.max(0.5, z - 0.25))}
                    className="p-2 hover:text-white transition-colors"
                    title="Thu nhỏ"
                  >
                    <ZoomOut className="w-5 h-5" />
                  </button>
                  <button 
                    onClick={() => setZoomLevel(z => Math.min(4, z + 0.25))}
                    className="p-2 hover:text-white transition-colors"
                    title="Phóng to"
                  >
                    <ZoomIn className="w-5 h-5" />
                  </button>
                </>
              )}

              <button 
                onClick={() => {
                  if (!document.fullscreenElement) {
                    document.documentElement.requestFullscreen();
                  } else {
                    document.exitFullscreen();
                  }
                }}
                className="p-2 hover:text-white transition-colors"
                title="Toàn màn hình"
              >
                <Maximize className="w-5 h-5" />
              </button>
              
              <button 
                onClick={() => {
                  setViewingIndex(null);
                  setZoomLevel(1);
                  setIsDrawingMode(false);
                }}
                className="p-2 hover:text-white transition-colors ml-2"
                title="Đóng (ESC)"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
          </div>

          {/* Main Content Area */}
          <div 
            className="flex-1 relative flex items-center justify-center overflow-hidden h-full pt-14 pb-16"
            onWheel={(e) => {
              if (isDrawingMode) return;
              if (e.deltaY < 0) {
                setZoomLevel(z => Math.min(4, z + 0.15));
              } else {
                setZoomLevel(z => Math.max(0.5, z - 0.15));
              }
            }}
          >
            {/* Prev Button (disabled during active drawing) */}
            {viewingIndex > 0 && !isDrawingMode && (
              <button 
                onClick={(e) => {
                  e.stopPropagation();
                  setViewingIndex(viewingIndex - 1);
                  setZoomLevel(1);
                }}
                className="absolute left-4 top-1/2 -translate-y-1/2 p-3 text-white/50 hover:text-white transition-colors z-20"
              >
                <ChevronLeft className="w-8 h-8" />
              </button>
            )}

            {/* Photo Canvas with Annotation Engine */}
            <div 
              className="w-full h-full flex items-center justify-center p-2 sm:p-4"
              style={{ 
                transform: !isDrawingMode ? `scale(${zoomLevel})` : 'scale(1)', 
                transition: isDrawingMode ? 'none' : 'transform 0.2s ease-out' 
              }}
            >
              <PhotoAnnotationCanvas
                file={filteredAndSortedFiles[viewingIndex]}
                imageUrl={filteredAndSortedFiles[viewingIndex].thumbnailLink?.replace(/=s\d+/, '=s2048') || ''}
                retouchedImageUrl={retouchedImages[filteredAndSortedFiles[viewingIndex].id]}
                onSaveRetouchedImage={(url) => {
                  handleSaveRetouchedImage(filteredAndSortedFiles[viewingIndex].id, url);
                }}
                annotations={currentFileAnnotations}
                onSaveAnnotations={(newAnnos) => {
                  handleSaveFileAnnotations(filteredAndSortedFiles[viewingIndex].id, newAnnos);
                }}
                isDrawingMode={isDrawingMode}
                setIsDrawingMode={setIsDrawingMode}
                userProfile={userProfile}
                onUpdateUserProfile={(updated) => {
                  if (setUserProfile) setUserProfile(updated);
                }}
                onOpenVIPModal={onOpenVIPModal}
                onOpenTopupModal={() => {
                  if (!userProfile) {
                    setShowAuthModal(true);
                  } else if (onOpenTopupModal) {
                    onOpenTopupModal();
                  }
                }}
                folderId={folderId}
              />
            </div>

            {/* Next Button (disabled during active drawing) */}
            {viewingIndex < filteredAndSortedFiles.length - 1 && !isDrawingMode && (
              <button 
                onClick={(e) => {
                  e.stopPropagation();
                  setViewingIndex(viewingIndex + 1);
                  setZoomLevel(1);
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-3 text-white/50 hover:text-white transition-colors z-20"
              >
                <ChevronRight className="w-8 h-8" />
              </button>
            )}
          </div>

          {/* Bottom Bar */}
          <div className="h-16 px-4 sm:px-6 flex items-center justify-between text-white/70 absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-black/90 via-black/60 to-transparent">
            <div className="text-xs sm:text-sm truncate max-w-[50%] sm:max-w-[70%] font-medium text-white/90 flex items-center gap-2">
              <span className="truncate">{filteredAndSortedFiles[viewingIndex].name}</span>
              {currentFileAnnotations.length > 0 && (
                <span className="bg-red-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0">
                  {currentFileAnnotations.length} ghi chú
                </span>
              )}
            </div>
            
            <button 
              onClick={(e) => {
                e.stopPropagation();
                toggleSelect(filteredAndSortedFiles[viewingIndex].id);
              }}
              className={`px-4 py-2 rounded-full font-bold text-xs sm:text-sm flex items-center gap-2 transition-all shadow-md active:scale-95 ${
                selectedIds.has(filteredAndSortedFiles[viewingIndex].id)
                  ? 'bg-sky-500 text-white shadow-sky-500/40 ring-2 ring-white/30'
                  : 'bg-white/20 hover:bg-white/30 text-white backdrop-blur-md border border-white/20'
              }`}
            >
              <Heart 
                className={`w-4 h-4 sm:w-5 sm:h-5 ${selectedIds.has(filteredAndSortedFiles[viewingIndex].id) ? 'fill-white text-white' : 'text-white'}`} 
              />
              <span>{selectedIds.has(filteredAndSortedFiles[viewingIndex].id) ? 'Đã chọn ảnh' : 'Chọn ảnh này'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Auth Modal */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onLoginSuccess={(profile) => {
          if (setUserProfile) setUserProfile(profile);
        }}
      />

      {/* User Profile / VIP Management Modal */}
      <UserProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        userProfile={userProfile}
        setUserProfile={(profile) => {
          if (setUserProfile) setUserProfile(profile);
        }}
        onOpenAuthModal={() => setShowAuthModal(true)}
        onOpenTopupModal={onOpenTopupModal}
        onOpenAdmin={onOpenAdmin}
      />

      {/* AI Handwritten Photo List Scanner Modal (VIP Only) */}
      <HandwrittenScannerModal
        isOpen={showHandwrittenModal}
        onClose={() => setShowHandwrittenModal(false)}
        files={files}
        selectedIds={selectedIds}
        onApplySelections={handleApplyHandwrittenSelections}
        userProfile={userProfile}
        setUserProfile={setUserProfile}
        onOpenAuthModal={() => setShowAuthModal(true)}
        onOpenTopupModal={onOpenTopupModal}
      />

      {/* Bulk ZIP Download Progress Modal */}
      {bulkDownloadState && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 border border-slate-100">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                    bulkDownloadState.phase === 'done'
                      ? 'bg-emerald-100 text-emerald-600'
                      : bulkDownloadState.phase === 'error'
                        ? 'bg-rose-100 text-rose-600'
                        : 'bg-sky-100 text-sky-600'
                  }`}
                >
                  {bulkDownloadState.phase === 'done' ? (
                    <CheckCircle2 className="w-6 h-6" />
                  ) : bulkDownloadState.phase === 'error' ? (
                    <AlertCircle className="w-6 h-6" />
                  ) : (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-800">
                    {bulkDownloadState.phase === 'downloading' && 'Đang tải ảnh đã chọn...'}
                    {bulkDownloadState.phase === 'zipping' && 'Đang đóng gói file ZIP...'}
                    {bulkDownloadState.phase === 'done' && 'Tải về hoàn tất!'}
                    {bulkDownloadState.phase === 'error' && 'Không thể tải ảnh'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {bulkDownloadState.phase === 'downloading' &&
                      `Đã tải ${bulkDownloadState.completed} / ${bulkDownloadState.total} ảnh`}
                    {bulkDownloadState.phase === 'zipping' &&
                      `Đang gộp ${bulkDownloadState.total - bulkDownloadState.failedCount} ảnh thành 1 file ZIP (${bulkDownloadState.zipProgress}%)`}
                    {bulkDownloadState.phase === 'done' &&
                      `Đã lưu ${bulkDownloadState.total - bulkDownloadState.failedCount} ảnh vào file ZIP.${
                        bulkDownloadState.failedCount > 0
                          ? ` (${bulkDownloadState.failedCount} ảnh không tải được)`
                          : ''
                      }`}
                    {bulkDownloadState.phase === 'error' && bulkDownloadState.errorMessage}
                  </p>
                </div>
              </div>
              {(bulkDownloadState.phase === 'done' || bulkDownloadState.phase === 'error') && (
                <button
                  type="button"
                  onClick={() => setBulkDownloadState(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {(bulkDownloadState.phase === 'downloading' || bulkDownloadState.phase === 'zipping') && (
              <div className="space-y-2.5">
                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      bulkDownloadState.phase === 'zipping' ? 'bg-emerald-500' : 'bg-sky-500'
                    }`}
                    style={{
                      width: `${
                        bulkDownloadState.phase === 'zipping'
                          ? Math.max(5, bulkDownloadState.zipProgress)
                          : Math.max(
                              5,
                              Math.round((bulkDownloadState.completed / Math.max(1, bulkDownloadState.total)) * 100)
                            )
                      }%`,
                    }}
                  />
                </div>

                {bulkDownloadState.phase === 'downloading' && bulkDownloadState.currentFileName && (
                  <p className="text-[11px] text-slate-500 truncate">
                    Đang xử lý: <span className="font-semibold text-slate-700">{bulkDownloadState.currentFileName}</span>
                  </p>
                )}

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={handleCancelBulkDownload}
                    className="px-4 py-2 rounded-full text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                  >
                    Hủy tải
                  </button>
                </div>
              </div>
            )}

            {(bulkDownloadState.phase === 'done' || bulkDownloadState.phase === 'error') && (
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setBulkDownloadState(null)}
                  className="px-5 py-2 rounded-full text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 transition cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
