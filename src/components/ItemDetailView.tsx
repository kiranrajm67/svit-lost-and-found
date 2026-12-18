import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ImagePlus,
  Loader2,
  Lock,
  Maximize2,
  MessageSquare,
  Package,
  Pencil,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { MAX_ITEM_PHOTOS, apiRequest, fileToValidatedDataUrl } from '../api';
import {
  ClaimSummary,
  Item,
  ItemPhoto,
  PossibleMatch,
  StatusHistoryEntry,
  User,
} from '../types';
import { StatusText } from './StatusText';

interface ItemDetailViewProps {
  itemId: number;
  currentUser: User | null;
  token: string | null;
  onBack: () => void;
  onSelectItem: (id: number) => void;
  onEditItem: (item: Item) => void;
  onDeleted: () => void;
  onPhotosChanged?: () => void;
  onOpenClaimThread: (claimId: number) => void;
  onRequireAuth: () => void;
}

const ACCEPTED_MIME =
  'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';

export function ItemDetailView({
  itemId,
  currentUser,
  token,
  onBack,
  onSelectItem,
  onEditItem,
  onDeleted,
  onPhotosChanged,
  onOpenClaimThread,
  onRequireAuth,
}: ItemDetailViewProps) {
  const [item, setItem] = useState<Item | null>(null);
  const [photos, setPhotos] = useState<ItemPhoto[]>([]);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [failedPhotoUrls, setFailedPhotoUrls] = useState<Record<string, boolean>>({});
  const [failedMatchIds, setFailedMatchIds] = useState<Record<number, boolean>>({});
  const [lightboxOpen, setLightboxOpen] = useState(false);

  // Inline quick photo management state
  const [showAddPhoto, setShowAddPhoto] = useState(false);
  const [pendingPhotoData, setPendingPhotoData] = useState<string | null>(null);
  const [pendingPhotoCaption, setPendingPhotoCaption] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [confirmDeletePhotoId, setConfirmDeletePhotoId] = useState<number | null>(null);
  const [confirmDeleteReport, setConfirmDeleteReport] = useState(false);
  const [deletingReport, setDeletingReport] = useState(false);
  const addFileInputRef = useRef<HTMLInputElement | null>(null);
  const addCameraInputRef = useRef<HTMLInputElement | null>(null);

  const [matches, setMatches] = useState<PossibleMatch[]>([]);
  const [history, setHistory] = useState<StatusHistoryEntry[]>([]);
  const [userClaim, setUserClaim] = useState<ClaimSummary | null>(null);
  const [itemClaims, setItemClaims] = useState<ClaimSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Claim submission form state
  const [showClaimForm, setShowClaimForm] = useState(false);
  const [verificationAnswer, setVerificationAnswer] = useState('');
  const [proofData, setProofData] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [submittingClaim, setSubmittingClaim] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    setActivePhotoIndex(0);
    setFailedPhotoUrls({});
    setFailedMatchIds({});
    setLightboxOpen(false);
    setShowAddPhoto(false);
    setPendingPhotoData(null);
    setPendingPhotoCaption('');
    setPhotoError(null);
    setConfirmDeletePhotoId(null);
    setConfirmDeleteReport(false);
    setShowClaimForm(false);
    try {
      const res = await apiRequest<{
        item: Item;
        photos?: ItemPhoto[];
        possible_matches: PossibleMatch[];
        status_history: StatusHistoryEntry[];
        user_claim: ClaimSummary | null;
        item_claims: ClaimSummary[];
      }>(`/api/items/${itemId}`, {}, token);

      setItem(res.item);
      setPhotos(res.photos || []);
      setMatches(res.possible_matches);
      setHistory(res.status_history);
      setUserClaim(res.user_claim);
      setItemClaims(res.item_claims);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load item.');
    } finally {
      setLoading(false);
    }
  }, [itemId, token]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (!lightboxOpen || photos.length === 0) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      } else if (e.key === 'ArrowLeft' && photos.length > 1) {
        setActivePhotoIndex((idx) => (idx - 1 + photos.length) % photos.length);
      } else if (e.key === 'ArrowRight' && photos.length > 1) {
        setActivePhotoIndex((idx) => (idx + 1) % photos.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen, photos.length]);

  const handleDelete = async () => {
    if (!item || !token) return;
    setDeletingReport(true);
    try {
      await apiRequest(`/api/items/${item.id}`, { method: 'DELETE' }, token);
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
      setDeletingReport(false);
      setConfirmDeleteReport(false);
    }
  };

  const handleSelectNewPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    setPhotoError(null);
    if (!file) return;
    setPhotoBusy(true);
    try {
      const dataUrl = await fileToValidatedDataUrl(file);
      setPendingPhotoData(dataUrl);
    } catch (err) {
      setPendingPhotoData(null);
      setPhotoError(err instanceof Error ? err.message : 'Invalid image.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleUploadNewPhoto = async () => {
    if (!item || !token || !pendingPhotoData) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const res = await apiRequest<{
        id: number;
        photo_url: string | null;
        photos: ItemPhoto[];
      }>(
        `/api/items/${item.id}/photos`,
        {
          method: 'POST',
          body: JSON.stringify({
            data: pendingPhotoData,
            caption: pendingPhotoCaption.trim() || undefined,
          }),
        },
        token
      );
      setPhotos(res.photos);
      setItem((prev) =>
        prev
          ? { ...prev, photo_url: res.photo_url, photo_count: res.photos.length }
          : prev
      );
      setActivePhotoIndex(Math.max(0, res.photos.length - 1));
      setShowAddPhoto(false);
      setPendingPhotoData(null);
      setPendingPhotoCaption('');
      onPhotosChanged?.();
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not upload photo.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSetCoverPhoto = async (photoId: number) => {
    if (!item || !token) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const res = await apiRequest<{
        photo_url: string | null;
        photos: ItemPhoto[];
      }>(
        `/api/items/${item.id}/photos/${photoId}/cover`,
        { method: 'PATCH' },
        token
      );
      setPhotos(res.photos);
      setItem((prev) =>
        prev
          ? { ...prev, photo_url: res.photo_url, photo_count: res.photos.length }
          : prev
      );
      setActivePhotoIndex(0);
      setConfirmDeletePhotoId(null);
      onPhotosChanged?.();
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not update cover photo.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async (photoId: number) => {
    if (!item || !token) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const res = await apiRequest<{
        photo_url: string | null;
        photos: ItemPhoto[];
      }>(
        `/api/items/${item.id}/photos/${photoId}`,
        { method: 'DELETE' },
        token
      );
      setPhotos(res.photos);
      setItem((prev) =>
        prev
          ? { ...prev, photo_url: res.photo_url, photo_count: res.photos.length }
          : prev
      );
      setActivePhotoIndex((idx) =>
        res.photos.length === 0 ? 0 : Math.min(idx, res.photos.length - 1)
      );
      setConfirmDeletePhotoId(null);
      onPhotosChanged?.();
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not remove photo.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleProofChange = async (file: File | undefined) => {
    setClaimError(null);
    if (!file) {
      setProofData(null);
      return;
    }
    try {
      const dataUrl = await fileToValidatedDataUrl(file);
      setProofData(dataUrl);
    } catch (err) {
      setProofData(null);
      setClaimError(err instanceof Error ? err.message : 'Invalid proof image.');
    }
  };

  const handleClaimSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!item || !token) return;
    setClaimError(null);
    if (verificationAnswer.trim().length < 10) {
      setClaimError(
        'Please provide at least 10 characters describing hidden marks, contents, or exact spot.'
      );
      return;
    }

    setSubmittingClaim(true);
    try {
      const res = await apiRequest<{ id: number }>(
        `/api/items/${item.id}/claim`,
        {
          method: 'POST',
          body: JSON.stringify({
            verification_answer: verificationAnswer.trim(),
            proof_data: proofData,
          }),
        },
        token
      );
      onOpenClaimThread(res.id);
    } catch (err) {
      setClaimError(
        err instanceof Error ? err.message : 'Could not submit claim.'
      );
    } finally {
      setSubmittingClaim(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 animate-pulse space-y-4">
        <div className="h-5 bg-slate-200 rounded w-1/3" />
        <div className="h-64 bg-slate-200 rounded" />
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
        <p className="text-sm text-rose-700 font-medium">
          {error || 'Item not found.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 bg-[#0F294A] text-white text-sm font-medium rounded-lg cursor-pointer"
        >
          Back to Listings
        </button>
      </div>
    );
  }

  const isOwner = currentUser?.id === item.user_id;
  const isAdmin = currentUser?.role === 'admin';
  const isLost = item.report_type === 'lost';
  const canEdit = Boolean(
    currentUser && (isAdmin || (isOwner && item.status === 'Reported'))
  );
  const canManagePhotos = Boolean(
    currentUser &&
      (isAdmin ||
        (isOwner && (item.status === 'Reported' || item.status === 'Under Review')))
  );
  const canClaim = Boolean(
    currentUser &&
      !isOwner &&
      !userClaim &&
      (item.status === 'Reported' || item.status === 'Under Review')
  );

  const safeIndex =
    photos.length > 0 ? Math.min(activePhotoIndex, photos.length - 1) : 0;
  const activePhoto = photos[safeIndex] || null;
  const activeFailed = activePhoto
    ? Boolean(failedPhotoUrls[activePhoto.photo_url])
    : false;

  return (
    <div className="space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Back to listings
      </button>

      {/* Main Detail Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-3">
            {activePhoto ? (
              <>
                {!activeFailed ? (
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    aria-label="Open full-size photo"
                    className="aspect-[4/3] w-full rounded-xl overflow-hidden bg-slate-100 border border-slate-200 block group cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F294A]"
                  >
                    <img
                      src={activePhoto.photo_url}
                      alt={
                        activePhoto.caption
                          ? `${item.name} — ${activePhoto.caption}`
                          : isLost
                          ? `Reference photo of ${item.name}`
                          : item.name
                      }
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedPhotoUrls((prev) => ({
                          ...prev,
                          [activePhoto.photo_url]: true,
                        }))
                      }
                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.01]"
                    />
                  </button>
                ) : (
                  <div className="aspect-[4/3] w-full rounded-xl bg-slate-100 border border-slate-200 flex flex-col items-center justify-center gap-2 text-slate-500">
                    <Package className="w-10 h-10 text-slate-400" aria-hidden="true" />
                    <span className="text-xs font-medium">{item.name}</span>
                  </div>
                )}

                <div className="flex items-start justify-between gap-3 text-xs text-slate-600">
                  <p className="leading-relaxed">
                    <span className="font-medium text-slate-700">
                      {isLost
                        ? 'Reference photo — shows how the item looked'
                        : 'Photo of found item'}
                    </span>
                    {activePhoto.caption ? (
                      <>
                        {' '}
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>{' '}
                        <span>{activePhoto.caption}</span>
                      </>
                    ) : null}
                  </p>
                  <div className="flex items-center gap-2 shrink-0 text-slate-500">
                    {photos.length > 1 && (
                      <span className="font-mono tabular-nums">
                        {safeIndex + 1} / {photos.length}
                      </span>
                    )}
                    {!activeFailed && (
                      <button
                        type="button"
                        onClick={() => setLightboxOpen(true)}
                        className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-[#0F294A] cursor-pointer"
                      >
                        <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Zoom
                      </button>
                    )}
                  </div>
                </div>

                {photos.length > 1 && (
                  <div className="grid grid-cols-4 gap-2">
                    {photos.map((photo, idx) => {
                      const thumbFailed = Boolean(failedPhotoUrls[photo.photo_url]);
                      const isActive = idx === safeIndex;
                      return (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => {
                            setActivePhotoIndex(idx);
                            setConfirmDeletePhotoId(null);
                          }}
                          aria-label={`View photo ${idx + 1}${
                            photo.caption ? `: ${photo.caption}` : ''
                          }`}
                          aria-current={isActive ? 'true' : undefined}
                          className={`aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 border cursor-pointer transition-colors ${
                            isActive
                              ? 'border-[#0F294A] ring-2 ring-[#0F294A]/20'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {!thumbFailed ? (
                            <img
                              src={photo.photo_url}
                              alt={photo.caption || `${item.name} thumbnail ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedPhotoUrls((prev) => ({
                                  ...prev,
                                  [photo.photo_url]: true,
                                }))
                              }
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-400">
                              <Package className="w-4 h-4" aria-hidden="true" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {canManagePhotos && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs">
                    {photos.length < MAX_ITEM_PHOTOS && !showAddPhoto && (
                      <button
                        type="button"
                        disabled={photoBusy}
                        onClick={() => {
                          setPhotoError(null);
                          setConfirmDeletePhotoId(null);
                          setShowAddPhoto(true);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-[#0F294A] hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                        Add photo
                      </button>
                    )}

                    {safeIndex > 0 && (
                      <button
                        type="button"
                        disabled={photoBusy}
                        onClick={() => handleSetCoverPhoto(activePhoto.id)}
                        className="font-medium text-slate-600 hover:text-[#0F294A] hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        Set as cover
                      </button>
                    )}

                    {confirmDeletePhotoId === activePhoto.id ? (
                      <span className="inline-flex items-center gap-2 text-slate-600">
                        <span>Remove photo?</span>
                        <button
                          type="button"
                          disabled={photoBusy}
                          onClick={() => handleRemovePhoto(activePhoto.id)}
                          className="font-semibold text-rose-700 hover:underline disabled:opacity-50 cursor-pointer"
                        >
                          {photoBusy ? 'Removing...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          disabled={photoBusy}
                          onClick={() => setConfirmDeletePhotoId(null)}
                          className="font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={photoBusy}
                        onClick={() => setConfirmDeletePhotoId(activePhoto.id)}
                        className="font-medium text-rose-700 hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="aspect-[4/3] w-full rounded-xl bg-slate-100 border border-slate-200 flex flex-col items-center justify-center gap-2.5 text-slate-500 px-6 text-center">
                <Package className="w-10 h-10 text-slate-400" aria-hidden="true" />
                <span className="text-xs font-medium text-slate-600">
                  {isLost ? 'No reference photo uploaded yet' : 'No photo provided'}
                </span>
                {canManagePhotos && !showAddPhoto && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoError(null);
                      setShowAddPhoto(true);
                    }}
                    className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F294A] hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    {isLost ? 'Upload Reference Photo' : 'Upload Photo'}
                  </button>
                )}
              </div>
            )}

            {photoError && (
              <div
                role="alert"
                className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-3 text-xs"
              >
                {photoError}
              </div>
            )}

            {showAddPhoto && canManagePhotos && (
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold text-slate-900">
                    {isLost ? 'Add a reference photo' : 'Add a photo'}
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {photos.length} / {MAX_ITEM_PHOTOS}
                  </span>
                </div>

                <input
                  ref={addFileInputRef}
                  type="file"
                  accept={ACCEPTED_MIME}
                  onChange={handleSelectNewPhoto}
                  disabled={photoBusy}
                  className="sr-only"
                  aria-label="Choose image to upload"
                />
                <input
                  ref={addCameraInputRef}
                  type="file"
                  accept={ACCEPTED_MIME}
                  capture="environment"
                  onChange={handleSelectNewPhoto}
                  disabled={photoBusy}
                  className="sr-only"
                  aria-label="Take image with camera"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => addFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    Choose image
                  </button>
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => addCameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    Take photo
                  </button>
                  {photoBusy && !pendingPhotoData && (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      Optimizing...
                    </span>
                  )}
                </div>

                {pendingPhotoData && (
                  <div className="aspect-[4/3] max-h-44 rounded-lg overflow-hidden border border-slate-200 bg-white">
                    <img
                      src={pendingPhotoData}
                      alt="Selected photo preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <input
                  type="text"
                  maxLength={100}
                  disabled={photoBusy}
                  value={pendingPhotoCaption}
                  onChange={(e) => setPendingPhotoCaption(e.target.value)}
                  aria-label="Optional photo caption"
                  placeholder={
                    isLost
                      ? 'Optional caption (e.g., How it looked before it was lost)'
                      : 'Optional caption (e.g., Side angle)'
                  }
                  className="w-full border border-slate-200 bg-white rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#0F294A]"
                />

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={!pendingPhotoData || photoBusy}
                    onClick={handleUploadNewPhoto}
                    className="px-4 py-2 bg-[#0F294A] hover:bg-slate-800 text-white text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    {photoBusy && pendingPhotoData ? 'Uploading...' : 'Upload Photo'}
                  </button>
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => {
                      setShowAddPhoto(false);
                      setPendingPhotoData(null);
                      setPendingPhotoCaption('');
                      setPhotoError(null);
                    }}
                    className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span
                  className={`font-semibold ${
                    item.report_type === 'found'
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                  }`}
                >
                  {item.report_type === 'found' ? 'Found Item Report' : 'Lost Item Report'}
                </span>
                <StatusText status={item.status} />
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                {item.name}
              </h1>

              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 py-4 border-y border-slate-200 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Category</dt>
                  <dd className="font-medium text-slate-900">{item.category_name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Brand</dt>
                  <dd className="font-medium text-slate-900">
                    {item.brand || 'Not specified'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Colour</dt>
                  <dd className="font-medium text-slate-900">{item.colour}</dd>
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <dt className="text-xs text-slate-500">Campus Location</dt>
                  <dd className="font-medium text-slate-900">{item.location}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Date</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {item.item_date}
                  </dd>
                </div>
              </dl>

              <div>
                <h2 className="text-xs font-semibold text-slate-500 mb-1.5">
                  Description
                </h2>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {item.description}
                </p>
              </div>

              {item.private_notes && (isOwner || isAdmin) && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3.5 text-xs text-amber-900">
                  <span className="font-semibold">Private Verification Notes: </span>
                  {item.private_notes}
                </div>
              )}

              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>
                  Posted by {item.reporter_label} · Phone and email are kept private until
                  verified.
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {!currentUser &&
                (item.status === 'Reported' || item.status === 'Under Review') && (
                  <button
                    type="button"
                    onClick={onRequireAuth}
                    className="px-5 py-2.5 bg-[#0F294A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    Sign in to Claim / Report Match
                  </button>
                )}

              {canClaim && !showClaimForm && (
                <button
                  type="button"
                  onClick={() => setShowClaimForm(true)}
                  className="px-5 py-2.5 bg-[#0F294A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {item.report_type === 'found'
                    ? 'This is Mine — Claim Item'
                    : 'I Found This — Report Match'}
                </button>
              )}

              {userClaim && (
                <button
                  type="button"
                  onClick={() => onOpenClaimThread(userClaim.id)}
                  className="px-5 py-2.5 bg-[#0F294A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" aria-hidden="true" />
                  Open Your Claim Thread ({userClaim.status})
                </button>
              )}

              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => onEditItem(item)}
                    className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                    Edit
                  </button>
                  {confirmDeleteReport ? (
                    <div className="inline-flex items-center gap-2 text-xs text-slate-600">
                      <span>Delete permanently?</span>
                      <button
                        type="button"
                        disabled={deletingReport}
                        onClick={handleDelete}
                        className="px-3 py-2 bg-rose-700 hover:bg-rose-800 text-white font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        {deletingReport ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        disabled={deletingReport}
                        onClick={() => setConfirmDeleteReport(false)}
                        className="px-2 py-2 text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteReport(true)}
                      className="px-4 py-2.5 bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-sm font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      Delete
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Inline Claim Verification Form */}
        {showClaimForm && canClaim && (
          <form
            onSubmit={handleClaimSubmit}
            className="mt-8 pt-6 border-t border-slate-200 space-y-4 max-w-2xl"
          >
            <h2 className="text-base font-bold text-slate-900">
              {item.report_type === 'found'
                ? 'Submit Ownership Verification'
                : 'Submit Found Match Details'}
            </h2>
            <p className="text-xs text-slate-500">
              Answer with specific details not visible publicly (e.g., contents inside,
              scratches, serial digits, lock screen, or exact time/spot).
            </p>

            {claimError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-3 text-xs">
                {claimError}
              </div>
            )}

            <div>
              <label
                htmlFor="claim-answer"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Verification Proof Details *
              </label>
              <textarea
                id="claim-answer"
                rows={3}
                required
                value={verificationAnswer}
                onChange={(e) => setVerificationAnswer(e.target.value)}
                placeholder="Describe hidden marks, contents, or identifying proof..."
                className="w-full border border-slate-200 rounded-lg p-3 text-sm focus:outline-none focus:border-[#0F294A]"
              />
            </div>

            <div>
              <label
                htmlFor="claim-proof"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Optional Proof Image (PNG, JPG, WEBP · Max 5 MB)
              </label>
              <input
                id="claim-proof"
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                onChange={(e) => handleProofChange(e.target.files?.[0])}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-200 file:bg-slate-50 file:text-slate-700 file:font-medium hover:file:bg-slate-100"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={submittingClaim}
                className="px-5 py-2.5 bg-[#0F294A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {submittingClaim ? 'Submitting...' : 'Submit Verification Request'}
              </button>
              <button
                type="button"
                onClick={() => setShowClaimForm(false)}
                className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Active Claims List for Poster / Admin */}
        {itemClaims.length > 0 && (
          <div className="mt-8 pt-6 border-t border-slate-200 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              Submitted Claims on This Item ({itemClaims.length})
            </h2>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
              {itemClaims.map((cl) => (
                <div
                  key={cl.id}
                  className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <span className="font-semibold text-slate-900">
                      Claim #{cl.id}
                    </span>{' '}
                    <span className="text-slate-500">· {cl.claimant_label}</span>
                    <span className="text-xs text-slate-400 ml-2 font-mono tabular-nums">
                      {cl.status}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenClaimThread(cl.id)}
                    className="px-3 py-1.5 text-xs font-semibold text-[#0F294A] border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    Open Thread
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Bottom Grid: Status History + Possible Matches */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Status History */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900">Status History</h2>
          </div>

          {history.length > 0 ? (
            <ol className="divide-y divide-slate-100">
              {history.map((entry) => (
                <li key={entry.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <StatusText status={entry.new_status} />
                    <span className="text-xs text-slate-400 font-mono tabular-nums">
                      {entry.created_at.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                  {entry.note && (
                    <p className="text-xs text-slate-600">{entry.note}</p>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-xs text-slate-500">
              Current status: {item.status}
            </p>
          )}
        </section>

        {/* Possible Matches */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Possible Matches (
              {item.report_type === 'lost' ? 'Found Items' : 'Lost Reports'})
            </h2>
            <span className="text-xs text-slate-500">
              Scored by category, colour, location &amp; date
            </span>
          </div>

          {matches.length > 0 ? (
            <div className="divide-y divide-slate-200">
              {matches.map((m) => (
                <div
                  key={m.item.id}
                  className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-16 h-12 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                      {m.item.photo_url && !failedMatchIds[m.item.id] ? (
                        <img
                          src={m.item.photo_url}
                          alt={
                            m.item.report_type === 'lost'
                              ? `Reference photo of ${m.item.name}`
                              : m.item.name
                          }
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedMatchIds((prev) => ({
                              ...prev,
                              [m.item.id]: true,
                            }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          <Package className="w-4 h-4" aria-hidden="true" />
                        </div>
                      )}
                    </div>

                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono tabular-nums font-bold text-emerald-700">
                          {m.score}% match
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="text-slate-600">
                          {m.reasons.join(' · ')}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 truncate">
                        {m.item.name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {m.item.location} <span aria-hidden="true">·</span>{' '}
                        <span className="font-mono tabular-nums">
                          {m.item.item_date}
                        </span>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectItem(m.item.id)}
                    className="px-3.5 py-2 text-xs font-semibold text-[#0F294A] border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Inspect Match
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-4">
              No strong opposite-type matches found yet.
            </p>
          )}
        </section>
      </div>

      {/* Lightbox Modal */}
      {lightboxOpen && activePhoto && !activeFailed && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Full-size photo of ${item.name}`}
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col items-center justify-center p-4 sm:p-8"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close photo viewer"
            className="absolute top-4 right-4 p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-6 h-6" aria-hidden="true" />
          </button>

          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-5xl w-full flex flex-col items-center gap-4"
          >
            <div className="relative w-full flex items-center justify-center">
              {photos.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setActivePhotoIndex(
                      (idx) => (idx - 1 + photos.length) % photos.length
                    )
                  }
                  aria-label="Previous photo"
                  className="absolute left-0 sm:-left-2 p-2.5 rounded-lg bg-slate-900/70 text-white hover:bg-slate-900 cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                </button>
              )}

              <img
                src={activePhoto.photo_url}
                alt={
                  activePhoto.caption
                    ? `${item.name} — ${activePhoto.caption}`
                    : isLost
                    ? `Reference photo of ${item.name}`
                    : item.name
                }
                referrerPolicy="no-referrer"
                onError={() => {
                  setFailedPhotoUrls((prev) => ({
                    ...prev,
                    [activePhoto.photo_url]: true,
                  }));
                  setLightboxOpen(false);
                }}
                className="max-h-[80vh] max-w-full object-contain rounded-lg"
              />

              {photos.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setActivePhotoIndex((idx) => (idx + 1) % photos.length)
                  }
                  aria-label="Next photo"
                  className="absolute right-0 sm:-right-2 p-2.5 rounded-lg bg-slate-900/70 text-white hover:bg-slate-900 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" aria-hidden="true" />
                </button>
              )}
            </div>

            <p className="text-xs sm:text-sm text-slate-200 text-center">
              {isLost
                ? 'Reference photo — shows how the item looked'
                : 'Photo of found item'}
              {activePhoto.caption ? ` · ${activePhoto.caption}` : ''}
              {photos.length > 1 ? ` · ${safeIndex + 1} / ${photos.length}` : ''}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
