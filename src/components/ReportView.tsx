import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  MAX_ITEM_PHOTOS,
  apiRequest,
  estimateBase64Bytes,
  fileToValidatedDataUrl,
  formatFileSize,
} from '../api';
import { Category, Item, ItemPhoto } from '../types';
import { DraftPhoto, PhotoUploader, getDraftPhotoKey } from './PhotoUploader';

interface ReportViewProps {
  categories: Category[];
  token: string | null;
  initialType: 'lost' | 'found';
  editingItem?: Item | null;
  onSaved: (itemId: number) => void;
  onCancel: () => void;
  onRequireAuth: () => void;
}

export function ReportView({
  categories,
  token,
  initialType,
  editingItem = null,
  onSaved,
  onCancel,
  onRequireAuth,
}: ReportViewProps) {
  const [reportType, setReportType] = useState<'lost' | 'found'>(
    editingItem?.report_type || initialType
  );
  const [name, setName] = useState(editingItem?.name || '');
  const [categoryId, setCategoryId] = useState(
    editingItem?.category_id ? String(editingItem.category_id) : ''
  );
  const [brand, setBrand] = useState(editingItem?.brand || '');
  const [colour, setColour] = useState(editingItem?.colour || '');
  const [location, setLocation] = useState(editingItem?.location || '');
  const [itemDate, setItemDate] = useState(
    editingItem?.item_date || new Date().toISOString().slice(0, 10)
  );
  const [description, setDescription] = useState(editingItem?.description || '');
  const [privateNotes, setPrivateNotes] = useState(
    editingItem?.private_notes || ''
  );
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [photosLoaded, setPhotosLoaded] = useState(!editingItem);
  const [loadingExisting, setLoadingExisting] = useState(Boolean(editingItem));
  const [processingPhotos, setProcessingPhotos] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const tempCounterRef = useRef(0);

  useEffect(() => {
    if (!editingItem || !token) return;
    let cancelled = false;
    setLoadingExisting(true);
    apiRequest<{ item: Item; photos?: ItemPhoto[] }>(
      `/api/items/${editingItem.id}`,
      {},
      token
    )
      .then((res) => {
        if (cancelled) return;
        const loadedPhotos: DraftPhoto[] = (res.photos || []).map((p) => ({
          kind: 'existing',
          id: p.id,
          previewUrl: p.photo_url,
          caption: p.caption || '',
        }));
        setPhotos(loadedPhotos);
        setPhotosLoaded(true);
        if (typeof res.item.private_notes === 'string') {
          setPrivateNotes(res.item.private_notes);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setPhotosLoaded(false);
        if (editingItem.photo_url) {
          setPhotoError(
            'Could not load existing photos for editing. Your current saved photo will be kept unless you reload.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingExisting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [editingItem, token]);

  if (!token) {
    return (
      <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">
          Sign in to Submit a Report
        </h1>
        <p className="text-sm text-slate-600">
          Campus registration ensures every lost or found report is accountable while
          keeping your phone number and email private.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-5 py-2.5 bg-[#0F294A] text-white text-sm font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
        >
          Sign In / Register
        </button>
      </div>
    );
  }

  const handleAddFiles = async (incoming: FileList | File[]) => {
    setPhotoError(null);
    const files = Array.from(incoming);
    if (files.length === 0) return;

    const remaining = MAX_ITEM_PHOTOS - photos.length;
    if (remaining <= 0) {
      setPhotoError(`You can upload up to ${MAX_ITEM_PHOTOS} photos per report.`);
      return;
    }

    const toProcess = files.slice(0, remaining);
    const skipped = files.length - toProcess.length;
    const errors: string[] = [];
    const added: DraftPhoto[] = [];

    setProcessingPhotos(true);
    try {
      for (const file of toProcess) {
        try {
          const dataUrl = await fileToValidatedDataUrl(file);
          tempCounterRef.current += 1;
          added.push({
            kind: 'new',
            tempId: `new-${Date.now()}-${tempCounterRef.current}`,
            dataUrl,
            previewUrl: dataUrl,
            caption: '',
            sizeLabel: formatFileSize(estimateBase64Bytes(dataUrl)),
          });
        } catch (err) {
          errors.push(
            `${file.name}: ${err instanceof Error ? err.message : 'Invalid image.'}`
          );
        }
      }

      if (added.length > 0) {
        setPhotos((prev) => [...prev, ...added].slice(0, MAX_ITEM_PHOTOS));
      }

      if (skipped > 0) {
        errors.push(
          `Only ${MAX_ITEM_PHOTOS} photos are allowed per report (${skipped} extra ${
            skipped === 1 ? 'file was' : 'files were'
          } skipped).`
        );
      }

      if (errors.length > 0) {
        setPhotoError(errors.join(' '));
      }
    } finally {
      setProcessingPhotos(false);
    }
  };

  const handleRemovePhoto = (key: string) => {
    setPhotoError(null);
    setPhotos((prev) => prev.filter((p) => getDraftPhotoKey(p) !== key));
  };

  const handleSetCoverPhoto = (key: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => getDraftPhotoKey(p) === key);
      if (!target) return prev;
      return [target, ...prev.filter((p) => getDraftPhotoKey(p) !== key)];
    });
  };

  const handleCaptionChange = (key: string, caption: string) => {
    setPhotos((prev) =>
      prev.map((p) => (getDraftPhotoKey(p) === key ? { ...p, caption } : p))
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (
      !name.trim() ||
      !categoryId ||
      !colour.trim() ||
      !location.trim() ||
      !itemDate ||
      !description.trim()
    ) {
      setError('Please complete all required fields.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingItem) {
        const payload: Record<string, unknown> = {
          name: name.trim(),
          category_id: Number(categoryId),
          brand: brand.trim() || null,
          colour: colour.trim(),
          location: location.trim(),
          item_date: itemDate,
          description: description.trim(),
          private_notes: privateNotes.trim() || null,
        };

        if (photosLoaded) {
          payload.existing_photos = photos
            .map((p, idx) =>
              p.kind === 'existing'
                ? { id: p.id, caption: p.caption, sort_order: idx }
                : null
            )
            .filter(Boolean);
          payload.new_photos = photos
            .map((p, idx) =>
              p.kind === 'new'
                ? { data: p.dataUrl, caption: p.caption, sort_order: idx }
                : null
            )
            .filter(Boolean);
        }

        await apiRequest(
          `/api/items/${editingItem.id}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          },
          token
        );
        onSaved(editingItem.id);
      } else {
        const res = await apiRequest<{ id: number }>(
          '/api/items',
          {
            method: 'POST',
            body: JSON.stringify({
              report_type: reportType,
              name: name.trim(),
              category_id: Number(categoryId),
              brand: brand.trim() || null,
              colour: colour.trim(),
              location: location.trim(),
              item_date: itemDate,
              description: description.trim(),
              private_notes: privateNotes.trim() || null,
              photos: photos
                .filter(
                  (p): p is Extract<DraftPhoto, { kind: 'new' }> =>
                    p.kind === 'new'
                )
                .map((p) => ({ data: p.dataUrl, caption: p.caption })),
            }),
          },
          token
        );
        onSaved(res.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {editingItem
              ? 'Edit Item Report'
              : reportType === 'lost'
              ? 'Report a Lost Item'
              : 'Post a Found Item'}
          </h1>
          <p className="text-sm text-slate-500">
            {editingItem
              ? 'Update item details or manage uploaded photos.'
              : reportType === 'lost'
              ? 'Add a photo showing how your item looked and key details so finders can recognize it.'
              : 'Share clear details and photos so our matching engine can help reunite the item with its owner.'}
          </p>
        </div>

        {!editingItem && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setReportType('lost')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                reportType === 'lost'
                  ? 'bg-white text-rose-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Lost Item
            </button>
            <button
              type="button"
              onClick={() => setReportType('found')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                reportType === 'found'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Found Item
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-3.5 text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {loadingExisting ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-xs text-slate-500">
            Loading existing report photos...
          </div>
        ) : (
          <PhotoUploader
            reportType={reportType}
            photos={photos}
            onAddFiles={handleAddFiles}
            onRemove={handleRemovePhoto}
            onSetCover={handleSetCoverPhoto}
            onCaptionChange={handleCaptionChange}
            processing={processingPhotos}
            disabled={submitting || (Boolean(editingItem) && !photosLoaded)}
            error={photoError}
          />
        )}

        <div className="border-t border-slate-200 pt-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="item-name"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Item Title *
            </label>
            <input
              id="item-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Casio Scientific Calculator"
              className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0F294A]"
            />
          </div>

          <div>
            <label
              htmlFor="item-category"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Category *
            </label>
            <select
              id="item-category"
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0F294A]"
            >
              <option value="">Select category...</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="item-brand"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Brand (Optional)
            </label>
            <input
              id="item-brand"
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g., Dell, Wildcraft, Boat"
              className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0F294A]"
            />
          </div>

          <div>
            <label
              htmlFor="item-colour"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Colour *
            </label>
            <input
              id="item-colour"
              type="text"
              required
              value={colour}
              onChange={(e) => setColour(e.target.value)}
              placeholder="e.g., Black, Blue, Silver"
              className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0F294A]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="item-location"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Campus Location *
            </label>
            <input
              id="item-location"
              type="text"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Central Library, Canteen, CSE Lab 2"
              className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0F294A]"
            />
          </div>

          <div>
            <label
              htmlFor="item-date"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Date {reportType === 'found' ? 'Found' : 'Lost'} *
            </label>
            <input
              id="item-date"
              type="date"
              required
              value={itemDate}
              onChange={(e) => setItemDate(e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-[#0F294A]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="item-description"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Public Description *
          </label>
          <textarea
            id="item-description"
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe visible condition or where on campus it was misplaced/found..."
            className="w-full border border-slate-200 rounded-lg p-3 text-sm focus:outline-none focus:border-[#0F294A]"
          />
        </div>

        <div>
          <label
            htmlFor="item-private-notes"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Private Verification Clues (Optional · Visible to Admin Only)
          </label>
          <textarea
            id="item-private-notes"
            rows={2}
            value={privateNotes}
            onChange={(e) => setPrivateNotes(e.target.value)}
            placeholder="Hidden stickers, exact contents, or serial digits used to verify true owners..."
            className="w-full border border-slate-200 rounded-lg p-3 text-sm focus:outline-none focus:border-[#0F294A]"
          />
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={submitting || processingPhotos || loadingExisting}
            className="px-6 py-2.5 bg-[#0F294A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Saving...'
              : editingItem
              ? 'Save Changes'
              : 'Submit Report'}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            Cancel
          </button>
        </div>
        </div>
      </form>
    </div>
  );
}
