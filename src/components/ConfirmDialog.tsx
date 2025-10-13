import { useEffect } from "react";

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
  variant?: "default" | "danger" | "warning";
  type?: "confirm" | "alert";
}

export default function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmText = "Confirm",
  cancelText = "Cancel",
  onConfirm,
  onCancel,
  variant = "default",
  type = "confirm",
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation(); // Prevent ESC from propagating to parent components
        onCancel();
      } else if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        e.stopPropagation(); // Prevent Enter from propagating to parent components
        onConfirm();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onConfirm, onCancel]);

  if (!isOpen) return null;

  const getVariantStyles = () => {
    switch (variant) {
      case "danger":
        return {
          icon: (
            <svg className="w-6 h-6 text-error" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
              <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          ),
          iconBg: "bg-error/10",
          buttonClass: "bg-error hover:bg-error/90 text-white border-error/30",
        };
      case "warning":
        return {
          icon: (
            <svg className="w-6 h-6 text-warning" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
              <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          ),
          iconBg: "bg-warning/10",
          buttonClass: "bg-warning hover:bg-warning/90 text-white border-warning/30",
        };
      default:
        return {
          icon: (
            <svg className="w-6 h-6 text-accent" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
              <path d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          ),
          iconBg: "bg-accent/10",
          buttonClass: "bg-accent hover:bg-accent-hover text-white border-accent/30",
        };
    }
  };

  const styles = getVariantStyles();

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[100] p-4 animate-fade-in"
      onClick={onCancel}
    >
      <div
        className="bg-bg-elevated border border-border-emphasis rounded-xl shadow-modal max-w-md w-full mx-4 animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Content */}
        <div className="p-5">
          <div className="flex items-start gap-3">
            {/* Icon */}
            <div className={`flex-shrink-0 w-10 h-10 rounded-full ${styles.iconBg} flex items-center justify-center`}>
              {styles.icon}
            </div>

            {/* Text */}
            <div className="flex-1 pt-0.5">
              <h3 className="text-base font-semibold text-text-primary mb-1.5">
                {title}
              </h3>
              <p className="text-sm text-text-secondary whitespace-pre-line leading-snug">
                {message}
              </p>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="border-t border-border-subtle px-5 py-3 flex items-center justify-end gap-2">
          {type === "confirm" && (
            <button
              onClick={onCancel}
              className="btn-secondary text-sm"
              autoFocus={variant === "danger"}
            >
              {cancelText}
            </button>
          )}
          <button
            onClick={onConfirm}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all focus:outline-none focus:ring-2 focus:ring-accent/20 border ${styles.buttonClass}`}
            autoFocus={variant !== "danger"}
          >
            {confirmText}
          </button>
        </div>

        {/* Keyboard hint */}
        <div className="px-5 pb-2.5 text-xs text-text-tertiary text-center">
          Press <kbd className="px-1.5 py-0.5 bg-bg-tertiary rounded border border-border-subtle font-mono text-[10px]">Enter</kbd> to confirm
          {type === "confirm" && (
            <>
              {" or "}
              <kbd className="px-1.5 py-0.5 bg-bg-tertiary rounded border border-border-subtle font-mono text-[10px]">Esc</kbd> to cancel
            </>
          )}
        </div>
      </div>
    </div>
  );
}
