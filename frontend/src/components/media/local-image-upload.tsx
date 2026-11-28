"use client";

import { Eye, ImageOff, Link2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resolveMediaUrl } from "@/lib/api";

function normalizeImageInputUrl(raw: string): string {
  const trimmed = raw.trim();
  const gdFile = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (gdFile) {
    return `https://drive.google.com/thumbnail?id=${gdFile[1]}&sz=w800`;
  }
  const gdOpen = trimmed.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
  if (gdOpen) {
    return `https://drive.google.com/thumbnail?id=${gdOpen[1]}&sz=w800`;
  }
  return trimmed;
}

export function LocalImageUpload({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (imageUrl: string | null) => void;
  folder?: string;
}) {
  const [urlInput, setUrlInput] = useState(value ?? "");
  const [previewSrc, setPreviewSrc] = useState<string | null>(resolveMediaUrl(value));
  const [loadFailed, setLoadFailed] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setUrlInput(value ?? "");
    setPreviewSrc(resolveMediaUrl(value));
    setLoadFailed(false);
    setLocalError(null);
  }, [value]);

  const applyAndPreview = () => {
    setLocalError(null);
    setLoadFailed(false);
    const trimmed = urlInput.trim();
    if (!trimmed) {
      onChange(null);
      setPreviewSrc(null);
      return;
    }
    if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://") && !trimmed.startsWith("/uploads/")) {
      setLocalError("Image URL must start with https:// or http://");
      return;
    }
    const normalized = normalizeImageInputUrl(trimmed);
    setUrlInput(normalized);
    onChange(normalized);
    setPreviewSrc(resolveMediaUrl(normalized));
  };

  return (
    <div className="space-y-2.5">
      <Label htmlFor="product-image-url" className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-stone-600">
        <Link2 className="h-3.5 w-3.5 text-orange-600" />
        Product Image URL
      </Label>

      <div className="flex gap-2">
        <Input
          id="product-image-url"
          type="url"
          value={urlInput}
          onChange={(e) => {
            const v = e.target.value;
            setUrlInput(v);
            setLocalError(null);
            if (!v.trim()) {
              onChange(null);
              setPreviewSrc(null);
            } else if (v.trim().startsWith("http://") || v.trim().startsWith("https://")) {
              onChange(normalizeImageInputUrl(v));
            }
          }}
          placeholder="https://example.com/images/veg-burger.jpg"
        />
        <Button type="button" variant="outline" onClick={applyAndPreview} className="shrink-0">
          <Eye className="mr-1.5 h-3.5 w-3.5" />
          Preview Image
        </Button>
        {urlInput && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="shrink-0 text-red-600 hover:bg-red-50"
            onClick={() => {
              setUrlInput("");
              setPreviewSrc(null);
              setLoadFailed(false);
              setLocalError(null);
              onChange(null);
            }}
            title="Clear Image URL"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>

      {previewSrc && !loadFailed ? (
        <div className="relative overflow-hidden rounded-xl border border-stone-200 bg-stone-50 dark:border-stone-700 dark:bg-stone-900">
          <img
            src={previewSrc}
            alt="Product preview"
            className="h-44 w-full object-cover"
            onError={() => {
              setLoadFailed(true);
              setLocalError("Could not load image from this URL — a placeholder will be shown in POS.");
            }}
          />
        </div>
      ) : previewSrc && loadFailed ? (
        <div className="flex h-32 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-amber-300 bg-amber-50/50 text-amber-800">
          <ImageOff className="h-6 w-6" />
          <p className="text-xs font-medium">Invalid or unreachable image URL (placeholder shown)</p>
        </div>
      ) : null}

      {localError && <p className="text-xs font-medium text-amber-700">{localError}</p>}
    </div>
  );
}
