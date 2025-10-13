import { useEffect } from "react";

export interface NotificationData {
  id: string;
  title: string;
  message: string;
  type: "success" | "error" | "info" | "processing";
  details?: {
    category?: string;
    tasksCount?: number;
    confidence?: number;
    extractedText?: string;
  };
  timestamp: number;
  taskId?: string; // Optional task ID to open on click
  onClick?: () => void; // Optional click handler
}

interface NotificationProps {
  notification: NotificationData;
  onDismiss: (id: string) => void;
}

export default function Notification({ notification, onDismiss }: NotificationProps) {
  // Auto-dismiss after 8 seconds for success, 12 seconds for error
  useEffect(() => {
    const timeout = notification.type === "error" ? 12000 : 8000;
    const timer = setTimeout(() => {
      onDismiss(notification.id);
    }, timeout);

    return () => clearTimeout(timer);
  }, [notification.id, notification.type, onDismiss]);

  const getIcon = () => {
    switch (notification.type) {
      case "success":
        return "✅";
      case "error":
        return "❌";
      case "processing":
        return "⏳";
      default:
        return "ℹ️";
    }
  };

  const getStyles = () => {
    switch (notification.type) {
      case "success":
        return "bg-green-900/95 border-green-600/50 text-green-50";
      case "error":
        return "bg-red-900/95 border-red-600/50 text-red-50";
      case "processing":
        return "bg-blue-900/95 border-blue-600/50 text-blue-50";
      case "info":
        return "bg-blue-900/95 border-blue-600/50 text-blue-50";
      default:
        return "bg-bg-elevated border-border-emphasis text-text-primary";
    }
  };

  const handleClick = () => {
    if (notification.onClick) {
      notification.onClick();
      onDismiss(notification.id); // Auto-dismiss when clicked
    }
  };

  const isClickable = !!notification.onClick;

  return (
    <div
      className={`${getStyles()} border rounded-lg shadow-lg p-4 min-w-[320px] max-w-md animate-slide-in-right ${
        isClickable ? 'cursor-pointer hover:shadow-xl hover:scale-[1.02] transition-all' : ''
      }`}
      role="alert"
      onClick={isClickable ? handleClick : undefined}
    >
      <div className="flex items-start gap-3">
        <div className="text-2xl flex-shrink-0">{getIcon()}</div>
        <div className="flex-1 min-w-0">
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

          {notification.details && (
            <div className="mt-2 pt-2 border-t border-current/10 space-y-1">
              {notification.details.category && (
                <div className="text-xs">
                  <span className="font-medium">Category:</span>{" "}
                  <span className="capitalize">{notification.details.category}</span>
                </div>
              )}
              {notification.details.tasksCount !== undefined && (
                <div className="text-xs">
                  <span className="font-medium">Tasks Created:</span>{" "}
                  {notification.details.tasksCount}
                </div>
              )}
              {notification.details.confidence !== undefined && (
                <div className="text-xs">
                  <span className="font-medium">Confidence:</span>{" "}
                  {(notification.details.confidence * 100).toFixed(0)}%
                </div>
              )}
              {notification.details.extractedText && (
                <div className="text-xs">
                  <span className="font-medium">Text:</span>{" "}
                  <span className="line-clamp-2">
                    {notification.details.extractedText}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
