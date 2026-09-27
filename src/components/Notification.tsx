import { useEffect } from "react";
import type { NotificationData } from "../types";

interface NotificationProps {
  notification: NotificationData;
  onDismiss: (id: string) => void;
}

const NOTIFICATION_STYLES: Record<NotificationData["type"], string> = {
  info: "bg-info-bg border-info/50 text-text-primary",
  success: "bg-success-bg border-success/50 text-text-primary",
  warning: "bg-warning-bg border-warning/50 text-text-primary",
  error: "bg-error-bg border-error/50 text-text-primary",
  processing: "bg-info-bg border-info/50 text-text-primary",
};

export default function Notification({ notification, onDismiss }: NotificationProps) {
  // Auto-dismiss after 8 seconds for success, 12 seconds for error
  useEffect(() => {
    const timeout = notification.type === "error" ? 12000 : 8000;
    const timer = setTimeout(() => {
      onDismiss(notification.id);
    }, timeout);

    return () => clearTimeout(timer);
  }, [notification.id, notification.type, onDismiss]);

  const handleClick = () => {
    if (notification.onClick) {
      notification.onClick();
      onDismiss(notification.id); // Auto-dismiss when clicked
    }
  };

  const isClickable = !!notification.onClick;

  return (
    <div
      className={`${NOTIFICATION_STYLES[notification.type]} border rounded-lg shadow-lg p-4 min-w-[320px] max-w-md animate-slide-in-right ${
        isClickable ? 'cursor-pointer hover:shadow-xl hover:scale-[1.02] transition-all' : ''
      }`}
      role="alert"
      onClick={isClickable ? handleClick : undefined}
    >
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 flex-1">
            <h4 className="font-semibold text-sm">{notification.title}</h4>
            {isClickable && (
              <svg
                className="w-3.5 h-3.5 opacity-60"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.5"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path d="M9 5l7 7-7 7" />
              </svg>
            )}
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDismiss(notification.id);
            }}
            className="text-text-tertiary hover:text-text-primary transition-colors flex-shrink-0 text-xl leading-none"
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
        <p className="text-xs mt-1 opacity-90">{notification.message}</p>
        {isClickable && (
          <p className="text-xs mt-1.5 opacity-70 italic">Click to open</p>
        )}

        {notification.category && (
          <div className="mt-2 pt-2 border-t border-current/10 text-xs">
            <span className="font-medium">Category:</span>{" "}
            <span className="capitalize">{notification.category}</span>
          </div>
        )}
      </div>
    </div>
  );
}
