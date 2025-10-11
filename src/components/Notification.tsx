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
        return "bg-success-bg border-success/30 text-success";
      case "error":
        return "bg-error-bg border-error/30 text-error";
      case "processing":
        return "bg-info-bg border-info/30 text-info";
      default:
        return "bg-bg-elevated border-border-emphasis text-text-primary";
    }
  };

  return (
    <div
      className={`${getStyles()} border rounded-lg shadow-lg p-4 min-w-[320px] max-w-md animate-slide-in-right`}
      role="alert"
    >
      <div className="flex items-start gap-3">
        <div className="text-2xl flex-shrink-0">{getIcon()}</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h4 className="font-semibold text-sm">{notification.title}</h4>
            <button
              onClick={() => onDismiss(notification.id)}
              className="text-text-tertiary hover:text-text-primary transition-colors flex-shrink-0"
              aria-label="Dismiss"
            >
              ×
            </button>
          </div>
          <p className="text-xs mt-1 opacity-90">{notification.message}</p>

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
