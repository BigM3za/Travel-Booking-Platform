'use client';
// Owner: Member 1. GEN-08: pick an image, see a preview, upload it to a backend image endpoint.
//
//   <ImageUpload
//     endpoint={`/hotels/${hotel.id}/images`}
//     label="Add a photo"
//     hint="Up to 5 photos."
//     onUploaded={() => router.refresh()}       // the endpoint's answer is passed in, typed by you
//   />
//
// The file is checked in the browser first (JPG or PNG, at most 5 MB) and sent as multipart/form-data under
// the backend's field name (apiClient.upload). The backend checks again; its message (wrong type, too large,
// photo limit reached, not your hotel...) is shown under the field.
import { useEffect, useId, useRef, useState } from 'react';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage } from '@/lib/api/errors';
import { IMAGE_ACCEPT, formatBytes, validateImageFile } from '@/lib/upload/image';
import { Button } from './button';
import { cx } from './cx';
import { useToast } from './toast';

export interface ImageUploadProps<T> {
  /** The backend path, as in Swagger without /api: `/posts/${id}/images`. */
  endpoint: string;
  /** Called with the endpoint's answer after a successful upload. */
  onUploaded?: (result: T) => void;
  label?: string;
  hint?: string;
  buttonLabel?: string;
  successMessage?: string;
  disabled?: boolean;
  className?: string;
}

export function ImageUpload<T = unknown>({
  endpoint,
  onUploaded,
  label = 'Image',
  hint,
  buttonLabel = 'Upload',
  successMessage = 'Image uploaded',
  disabled = false,
  className,
}: ImageUploadProps<T>) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  // Free the preview's memory when it is replaced or the component goes away.
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  function choose(chosen: File | undefined) {
    setError(null);
    setFile(null);
    setPreview(null);
    if (!chosen) return;
    const problem = validateImageFile(chosen);
    if (problem) {
      setError(problem);
      if (input.current) input.current.value = '';
      return;
    }
    setFile(chosen);
    setPreview(URL.createObjectURL(chosen));
  }

  function clear() {
    choose(undefined);
    if (input.current) input.current.value = '';
  }

  async function upload() {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const result = await apiClient.upload<T>(endpoint, file);
      clear();
      toast.success(successMessage);
      onUploaded?.(result);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setUploading(false);
    }
  }

  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  return (
    <div className={cx('space-y-2', className)}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input
        ref={input}
        id={id}
        type="file"
        accept={IMAGE_ACCEPT}
        disabled={disabled || uploading}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, error ? errorId : null].filter(Boolean).join(' ')}
        onChange={(event) => choose(event.target.files?.[0])}
        className="block w-full text-sm text-muted file:mr-3 file:min-h-10 file:rounded-md file:border file:border-border-strong file:bg-surface file:px-3 file:text-sm file:font-medium file:text-foreground hover:file:bg-slate-50"
      />
      <p id={hintId} className="text-xs text-subtle">
        JPG or PNG, at most 5 MB.{hint ? ` ${hint}` : ''}
      </p>

      {file && preview && (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-surface p-3 sm:flex-row sm:items-center">
          {/* A local blob: preview, so next/image (which optimises server URLs) doesn't apply. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Preview of the chosen image" className="h-24 w-32 rounded object-cover" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-medium">{file.name}</p>
            <p className="text-subtle">{formatBytes(file.size)}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={clear} disabled={uploading}>
              Remove
            </Button>
            <Button size="sm" onClick={upload} loading={uploading} disabled={disabled}>
              {buttonLabel}
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p id={errorId} role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
