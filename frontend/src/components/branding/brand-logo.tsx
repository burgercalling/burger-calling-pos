"use client";

import { useEffect, useState } from "react";

import { useBranding } from "@/hooks/use-system";
import { resolveMediaUrl } from "@/lib/api";

export function BrandLogo({
  size = "md",
  showName = true,
  subtitle,
  dark = false,
  className = "",
}: {
  size?: "sm" | "md" | "lg";
  showName?: boolean;
  subtitle?: string;
  dark?: boolean;
  className?: string;
}) {
  const { data: branding } = useBranding();
  const [imgFailed, setImgFailed] = useState(false);

  const brandName = branding?.brand_name?.trim() || "POS System";
  const logoSrc = resolveMediaUrl(branding?.logo_url);

  useEffect(() => {
    setImgFailed(false);
  }, [logoSrc]);

  const initials = brandName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "POS";

  const boxClass =
    size === "sm"
      ? "h-8 w-8"
      : size === "lg"
      ? "h-14 w-14"
      : "h-10 w-10";

  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      {logoSrc && !imgFailed ? (
        <div className={`${boxClass} shrink-0 overflow-hidden rounded-lg bg-transparent`}>
          <img
            src={logoSrc}
            alt={brandName}
            onError={() => setImgFailed(true)}
            className="h-full w-full object-contain"
          />
        </div>
      ) : (
        <div
          className={`${boxClass} flex shrink-0 items-center justify-center rounded-xl bg-orange-600 font-black text-white shadow-xs ${
            size === "sm" ? "text-xs" : size === "lg" ? "text-lg" : "text-sm"
          }`}
        >
          {initials}
        </div>
      )}

      {showName && (
        <div className="min-w-0">
          <p
            className={`truncate font-extrabold tracking-tight ${
              size === "lg" ? "text-xl" : size === "sm" ? "text-sm" : "text-base"
            } ${dark ? "text-white" : "text-stone-900 dark:text-stone-100"}`}
          >
            {brandName}
          </p>
          {subtitle && (
            <p className={`truncate text-xs ${dark ? "text-stone-400" : "text-stone-500"}`}>
              {subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
