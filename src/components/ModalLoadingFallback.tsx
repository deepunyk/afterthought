export default function ModalLoadingFallback() {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="rounded-xl border border-border-subtle bg-bg-elevated px-4 py-3 text-sm font-medium text-text-secondary shadow-modal">
        Loading...
      </div>
    </div>
  );
}
