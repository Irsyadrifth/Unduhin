"use client";

import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { CloudUpload, Trash2 } from "lucide-react";
import { cn, formatBytes } from "@/lib/format";

interface FileDropzoneProps {
  file: File | null;
  onFile: (file: File) => void;
  onClear: () => void;
  accept: string;
  maxBytes: number;
  title: string;
  subtitle: string;
  note: string;
  fileIcon: ReactNode;
  disabled?: boolean;
  onReject: (message: string) => void;
}

/**
 * Shared drag-and-drop / click-to-browse uploader. Renders a big dashed target
 * when empty and a compact file card (with "Ganti file" and delete) afterwards.
 */
export function FileDropzone({
  file,
  onFile,
  onClear,
  accept,
  maxBytes,
  title,
  subtitle,
  note,
  fileIcon,
  disabled = false,
  onReject,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const openPicker = () => {
    if (disabled) return;
    inputRef.current?.click();
  };

  const handleFiles = (files: FileList | null) => {
    const next = files?.[0];
    if (!next) return;
    if (next.size === 0) {
      onReject("File yang dipilih kosong (0 byte).");
      return;
    }
    if (next.size > maxBytes) {
      onReject(
        `Ukuran file ${formatBytes(next.size)} melebihi batas ${formatBytes(maxBytes)}. Pilih file yang lebih kecil, ya.`,
      );
      return;
    }
    onFile(next);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    if (!dragging) setDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    handleFiles(event.dataTransfer.files);
  };

  return (
    <div onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        tabIndex={-1}
        onChange={(event) => {
          handleFiles(event.target.files);
          event.target.value = "";
        }}
      />

      {file ? (
        <div
          className={cn(
            "flex flex-col gap-3 rounded-2xl border-[3px] border-ink bg-white p-4 shadow-brutal-sm transition-all sm:flex-row sm:items-center",
            dragging && "-translate-y-0.5 bg-lime/30 shadow-brutal",
          )}
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-lime shadow-brutal-sm">
            {fileIcon}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold sm:text-base" title={file.name}>
              {file.name}
            </p>
            <p className="mt-0.5 font-mono text-[11px] font-semibold text-ink/60">
              {formatBytes(file.size)} · siap diproses
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={openPicker}
              className="btn-pop rounded-lg border-2 border-ink bg-white px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-wide shadow-brutal-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              Ganti file
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={onClear}
              aria-label="Hapus file yang dipilih"
              className="btn-pop flex h-9 w-9 items-center justify-center rounded-lg border-2 border-ink bg-orange-soft shadow-brutal-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={openPicker}
          className={cn(
            "group flex w-full flex-col items-center justify-center rounded-2xl border-[3px] border-dashed border-ink bg-cream px-5 py-8 text-center transition-all duration-150 sm:py-10",
            "hover:bg-lime/25",
            dragging && "-translate-y-0.5 border-solid bg-lime/50 shadow-brutal-md",
            disabled && "cursor-not-allowed opacity-60",
          )}
        >
          <span
            className={cn(
              "flex h-16 w-16 -rotate-3 items-center justify-center rounded-2xl border-[3px] border-ink bg-violet text-white shadow-brutal transition-transform duration-200 group-hover:rotate-0",
              dragging && "rotate-0",
            )}
          >
            <CloudUpload className="h-7 w-7" strokeWidth={2.4} aria-hidden="true" />
          </span>
          <span className="mt-5 block text-lg font-bold sm:text-xl">{title}</span>
          <span className="mt-1 block max-w-sm text-sm font-medium leading-relaxed text-ink/65">
            {subtitle}
          </span>
          <span className="mt-4 inline-flex rounded-md border-2 border-ink bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-ink/70">
            {note}
          </span>
        </button>
      )}
    </div>
  );
}
