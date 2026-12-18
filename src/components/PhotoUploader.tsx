import { ChangeEvent, DragEvent, useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, Package, Upload } from 'lucide-react';
import { MAX_ITEM_PHOTOS } from '../api';

export type DraftPhoto =
  | {
      kind: 'existing';
      id: number;
      previewUrl: string;
      caption: string;
    }
  | {
      kind: 'new';
      tempId: string;
      dataUrl: string;
      previewUrl: string;
      caption: string;
      sizeLabel: string;
    };

export function getDraftPhotoKey(photo: DraftPhoto): string {
  return photo.kind === 'existing' ? `existing-${photo.id}` : photo.tempId;
}

interface PhotoUploaderProps {
  reportType: 'lost' | 'found';
  photos: DraftPhoto[];
  onAddFiles: (files: FileList | File[]) => void;
  onRemove: (key: string) => void;
  onSetCover: (key: string) => void;
  onCaptionChange: (key: string, caption: string) => void;
  processing?: boolean;
  disabled?: boolean;
  error?: string | null;
  maxPhotos?: number;
}

const ACCEPTED_MIME =
  'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';

export function PhotoUploader({
  reportType,
  photos,
  onAddFiles,
  onRemove,
  onSetCover,
  onCaptionChange,
  processing = false,
  disabled = false,
  error = null,
  maxPhotos = MAX_ITEM_PHOTOS,
}: PhotoUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [failedKeys, setFailedKeys] = useState<Record<string, boolean>>({});

  const isBusy = processing || disabled;
  const remaining = Math.max(0, maxPhotos - photos.length);
  const isLost = reportType === 'lost';

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.currentTarget.files;
    if (selected && selected.length > 0) {
      onAddFiles(Array.from(selected));
    }
    e.currentTarget.value = '';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isBusy && remaining > 0) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isBusy || remaining <= 0) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(Array.from(e.dataTransfer.files));
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-slate-900">
            {isLost
              ? 'Reference photos of your lost item'
              : 'Photos of the found item'}
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            {isLost
              ? `Upload up to ${maxPhotos} existing photos showing how the item looked before it was lost (gallery photo, product image, or close-up of a sticker or mark).`
              : `Upload up to ${maxPhotos} clear photos from different angles. Avoid exposing hidden identifying details so you can verify the owner.`}
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
          {photos.length} / {maxPhotos}
        </span>
      </div>

      {remaining > 0 ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed px-5 py-6 text-center transition-colors ${
            isDragging
              ? 'border-[#0F294A] bg-slate-100/80'
              : 'border-slate-300 bg-slate-50/70'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_MIME}
            onChange={handleInputChange}
            disabled={isBusy}
            className="sr-only"
            aria-label={isLost ? 'Choose reference photos' : 'Choose item photos'}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept={ACCEPTED_MIME}
            capture="environment"
            onChange={handleInputChange}
            disabled={isBusy}
            className="sr-only"
            aria-label="Take a photo with camera"
          />

          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[#0F294A]">
              {processing ? (
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              ) : (
                <ImagePlus className="w-5 h-5" aria-hidden="true" />
              )}
            </div>

            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-800">
                {processing
                  ? 'Optimizing photo...'
                  : isLost
                  ? 'Drop reference photos here, or pick from your device'
                  : 'Drop item photos here, or pick from your device'}
              </p>
              <p className="text-xs text-slate-500">
                PNG, JPG, or WEBP <span aria-hidden="true">·</span> Up to 5 MB each{' '}
                <span aria-hidden="true">·</span> Large phone photos resize automatically
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F294A] hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Choose Photos
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                Take Photo
              </button>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          Maximum of {maxPhotos} photos added. Remove one to upload another.
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-3 text-xs"
        >
          {error}
        </div>
      )}

      {photos.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {photos.map((photo, index) => {
            const key = getDraftPhotoKey(photo);
            const isCover = index === 0;
            const failed = Boolean(failedKeys[key]);

            return (
              <div
                key={key}
                className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col"
              >
                <div className="aspect-[4/3] w-full bg-slate-100 overflow-hidden">
                  {!failed ? (
                    <img
                      src={photo.previewUrl}
                      alt={
                        photo.caption.trim()
                          ? photo.caption.trim()
                          : `${isLost ? 'Reference' : 'Item'} photo ${index + 1}`
                      }
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedKeys((prev) => ({ ...prev, [key]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-slate-400 text-xs">
                      <Package className="w-7 h-7" aria-hidden="true" />
                      <span>Preview unavailable</span>
                    </div>
                  )}
                </div>

                <div className="p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isCover ? (
                        <span className="font-semibold text-[#0F294A]">
                          Cover photo
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onSetCover(key)}
                          className="font-medium text-slate-600 hover:text-[#0F294A] hover:underline disabled:opacity-50 cursor-pointer"
                        >
                          Set as cover
                        </button>
                      )}
                      {photo.kind === 'new' && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-400 truncate">
                            {photo.sizeLabel}
                          </span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onRemove(key)}
                      className="font-medium text-rose-700 hover:text-rose-800 hover:underline disabled:opacity-50 shrink-0 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>

                  <input
                    type="text"
                    maxLength={100}
                    disabled={disabled}
                    value={photo.caption}
                    onChange={(e) => onCaptionChange(key, e.target.value)}
                    aria-label={`Caption for photo ${index + 1}`}
                    placeholder={
                      isLost
                        ? 'Optional caption (e.g., How it looked from the front)'
                        : 'Optional caption (e.g., Front angle)'
                    }
                    className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#0F294A]"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
