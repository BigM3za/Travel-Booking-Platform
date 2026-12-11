'use client';
// Owner: Member 8. BLG-10, GEN-08: photos chosen for a post that doesn't exist yet. Each file is checked in the
// browser (JPG or PNG, at most 5 MB, at most 5 photos); the editor uploads them once the post is created, and
// the backend checks them again.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { IMAGE_ACCEPT, formatBytes, validateImageFile } from '@/lib/upload/image';
import { BLOG_LIMITS } from './blog-utils';

export function PendingImagesPicker({
  files,
  onChange,
  disabled,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const previews = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);

  // Free the previews' memory when the list changes or the form goes away.
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  function add(chosen: FileList | null) {
    if (!chosen) return;
    const next = [...files];
    const errors: string[] = [];
    for (const file of Array.from(chosen)) {
      const problem = validateImageFile(file);
      if (problem) errors.push(`${file.name}: ${problem}`);
      else if (next.length >= BLOG_LIMITS.imagesMax) errors.push(`${file.name}: a post can have at most ${BLOG_LIMITS.imagesMax} photos.`);
      else next.push(file);
    }
    setProblems(errors);
    onChange(next);
    if (input.current) input.current.value = '';
  }

  const full = files.length >= BLOG_LIMITS.imagesMax;

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        Photos
      </label>
      <input
        ref={input}
        id={id}
        type="file"
        multiple
        accept={IMAGE_ACCEPT}
        disabled={disabled || full}
        aria-describedby={`${id}-hint`}
        onChange={(event) => add(event.target.files)}
        className="block w-full text-sm text-muted file:mr-3 file:min-h-10 file:rounded-md file:border file:border-border-strong file:bg-surface file:px-3 file:text-sm file:font-medium file:text-foreground hover:file:bg-slate-50"
      />
      <p id={`${id}-hint`} className="text-xs text-subtle">
        Optional. JPG or PNG, at most 5 MB each, up to {BLOG_LIMITS.imagesMax} photos ({files.length}/{BLOG_LIMITS.imagesMax}).
      </p>
      {problems.length > 0 && (
        <ul role="alert" className="space-y-1 text-sm text-danger">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      {files.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="space-y-1 rounded-md border border-border p-2">
              {/* A local blob: preview. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previews[index]} alt={`Preview of ${file.name}`} className="h-24 w-full rounded object-cover" />
              <p className="truncate text-xs" title={file.name}>
                {file.name} · {formatBytes(file.size)}
              </p>
              <Button
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => onChange(files.filter((_, i) => i !== index))}
                aria-label={`Remove ${file.name}`}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
