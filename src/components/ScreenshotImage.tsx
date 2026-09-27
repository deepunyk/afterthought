import { useState } from "react";

interface ScreenshotImageProps {
  src: string;
  alt: string;
  className: string;
  fallbackMessage?: string;
  fallbackClassName?: string;
}

export default function ScreenshotImage({
  src,
  alt,
  className,
  fallbackMessage,
  fallbackClassName,
}: ScreenshotImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (failedSrc === src) {
    return (
      <div
        role="img"
        aria-label={fallbackMessage || `${alt} unavailable`}
        className={
          fallbackClassName ||
          "flex h-full w-full items-center justify-center bg-bg-tertiary text-text-tertiary"
        }
      >
        {fallbackMessage || (
          <svg
            aria-hidden="true"
            className="h-12 w-12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <rect x="4" y="3" width="16" height="16" rx="2" opacity="0.35" />
            <rect x="3" y="6" width="16" height="16" rx="2" opacity="0.65" />
            <rect x="5" y="9" width="16" height="16" rx="2" />
          </svg>
        )}
      </div>
    );
  }

  return <img src={src} alt={alt} className={className} onError={() => setFailedSrc(src)} />;
}
