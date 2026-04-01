import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getApproxSpendSummary, MODEL_OPTIONS } from "../constants/models";

interface OnboardingProps {
  onComplete: () => void;
  onSkip: () => void;
}

interface OnboardingSettings {
  openai_api_key: string | null;
  openai_model: string | null;
  snipping_shortcut: string | null;
  watched_folders: string | null;
}

type PlatformName = "Windows" | "macOS" | "Linux";

const ONBOARDING_STEPS = [
  {
    label: "Start here",
    eyebrow: "Why Afterthought",
    title: "Catch the interruption without breaking focus.",
    description: "Why this exists.",
  },
  {
    label: "Connect AI",
    eyebrow: "Required setup",
    title: "Add your OpenAI API key.",
    description: "Needed for screenshot analysis.",
  },
  {
    label: "First capture",
    eyebrow: "Ready to use",
    title: "Take your first screenshot.",
    description: "The product teaches itself from here.",
  },
] as const;

function parseWatchedFolders(rawFolders: string | null | undefined): string | null {
  if (!rawFolders) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawFolders);
    if (Array.isArray(parsed)) {
      const firstFolder = parsed.find((folder): folder is string => typeof folder === "string" && folder.length > 0);
      return firstFolder ?? null;
    }
  } catch {
    return null;
  }

  return null;
}

function getPlatformLabel(os: string): PlatformName {
  if (os === "darwin") {
    return "macOS";
  }

  if (os === "linux") {
    return "Linux";
  }

  return "Windows";
}

function getScreenshotShortcut(platform: PlatformName): string {
  switch (platform) {
    case "macOS":
      return "Cmd + Shift + 4";
    case "Linux":
      return "PrtScn or Shift + PrtScn";
    default:
      return "Win + Shift + S";
  }
}

function getFallbackScreenshotPath(platform: PlatformName): string {
  switch (platform) {
    case "macOS":
      return "~/Desktop";
    case "Linux":
      return "~/Pictures";
    default:
      return "Pictures\\Screenshots";
  }
}

export default function Onboarding({ onComplete, onSkip }: OnboardingProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [apiKey, setApiKey] = useState("");
  const [validating, setValidating] = useState(false);
  const [apiKeyValid, setApiKeyValid] = useState(false);
  const [hasSavedApiKey, setHasSavedApiKey] = useState(false);
  const [apiKeyError, setApiKeyError] = useState<string | null>(null);
  const [platform, setPlatform] = useState<PlatformName>("Windows");
  const [watchedFolder, setWatchedFolder] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState("gpt-5.4-nano");
  const [snippingShortcut, setSnippingShortcut] = useState("Ctrl+Alt+S");
  const contentRef = useRef<HTMLDivElement>(null);

  const totalSteps = ONBOARDING_STEPS.length;
  const hasConfiguredApiKey = hasSavedApiKey || apiKeyValid;

  useEffect(() => {
    let cancelled = false;

    const loadOnboardingContext = async () => {
      try {
        const detectedPlatform = await invoke<string>("get_platform");
        if (!cancelled) {
          setPlatform(getPlatformLabel(detectedPlatform));
        }
      } catch {
        if (!cancelled) {
          setPlatform("Windows");
        }
      }

      let resolvedFolder: string | null = null;

      try {
        const settings = await invoke<OnboardingSettings>("get_settings");
        if (cancelled) {
          return;
        }

        resolvedFolder = parseWatchedFolders(settings.watched_folders);
        setSelectedModel(settings.openai_model || "gpt-5.4-nano");
        setSnippingShortcut(settings.snipping_shortcut || "Ctrl+Alt+S");

        if (settings.openai_api_key) {
          setHasSavedApiKey(true);
          setApiKeyValid(true);
        }
      } catch {
        // Fall back to the platform default folder below.
      }

      if (!resolvedFolder) {
        try {
          resolvedFolder = await invoke<string | null>("get_default_watched_folder");
        } catch {
          resolvedFolder = null;
        }
      }

      if (!cancelled) {
        setWatchedFolder(resolvedFolder);
      }
    };

    void loadOnboardingContext();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onSkip();
        return;
      }

      if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName ?? "";
      const isTextField = tagName === "INPUT" || tagName === "TEXTAREA";

      if (currentStep === 1 && !hasConfiguredApiKey) {
        if (isTextField && apiKey.trim() && !validating) {
          event.preventDefault();
          void testAndSaveApiKey();
        }
        return;
      }

      if (!isTextField) {
        event.preventDefault();
        handleNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [apiKey, currentStep, hasConfiguredApiKey, onSkip, validating]);

  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [currentStep]);

  const handleNext = () => {
    if (currentStep < totalSteps - 1) {
      setCurrentStep((step) => step + 1);
      return;
    }

    onComplete();
  };

  const handlePrevious = () => {
    if (currentStep > 0) {
      setCurrentStep((step) => step - 1);
    }
  };

  const canProceedFromStep = (step: number): boolean => {
    if (step === 1) {
      return hasConfiguredApiKey;
    }

    return true;
  };

  const navigateToStep = (step: number) => {
    if (step > currentStep && !canProceedFromStep(step - 1)) {
      return;
    }

    setCurrentStep(step);
  };

  const testAndSaveApiKey = async () => {
    const trimmedApiKey = apiKey.trim();
    if (!trimmedApiKey) {
      setApiKeyError("Paste an API key to continue.");
      return;
    }

    setValidating(true);
    setApiKeyError(null);

    try {
      const isValidFormat = await invoke<boolean>("validate_api_key", { apiKey: trimmedApiKey });
      if (!isValidFormat) {
        setApiKeyError("API keys should start with 'sk-'.");
        return;
      }

      const isValid = await invoke<boolean>("test_api_key", { apiKey: trimmedApiKey });
      if (!isValid) {
        setApiKeyError("That key could not be validated. Check it and try again.");
        setApiKeyValid(false);
        return;
      }

      await invoke("update_settings", {
        apiKey: trimmedApiKey,
        watchedFolders: null,
      });

      setApiKeyValid(true);
      setHasSavedApiKey(true);
      setApiKey("");
      setApiKeyError(null);
    } catch (error) {
      setApiKeyError(`Validation failed: ${error}`);
      setApiKeyValid(false);
    } finally {
      setValidating(false);
    }
  };

  const renderValueStep = () => {
    const flowSteps = [
      "Take the screenshot when something important appears.",
      "Add a quick note only if it needs extra context.",
      "Afterthought processes it and tracks any action items.",
      "You come back later, or the reminder brings it back at the right time.",
    ];

    return (
      <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/20 bg-sky-400/10 px-3 py-1 text-xs font-medium uppercase tracking-[0.18em] text-sky-300">
            <span className="h-2 w-2 rounded-full bg-sky-300" />
            When you cannot stop right now
          </div>

          <div className="space-y-3">
            <h1 className="max-w-3xl text-3xl font-bold leading-tight text-text-primary md:text-4xl">
              Catch the interruption without breaking focus.
            </h1>
            <p className="max-w-2xl text-sm leading-6 text-text-secondary md:text-base">
              Save it now. Handle it later. Keep the context intact.
            </p>
          </div>

        </div>

        <div className="space-y-4">
          <div className="rounded-3xl border border-border-subtle bg-bg-secondary/80 p-4">
            <p className="text-sm font-semibold text-text-primary">How it works</p>
            <p className="mt-2 text-sm text-text-secondary">
              Use it when something important appears and stopping right now would break your focus.
            </p>
            <div className="mt-3 space-y-2">
              {flowSteps.map((item, index) => (
                <div key={item} className="flex items-start gap-3 rounded-2xl border border-border-subtle bg-bg-primary/60 p-3">
                  <div className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-sky-400/15 text-xs font-semibold text-sky-200">
                    {index + 1}
                  </div>
                  <p className="text-sm text-text-secondary">{item}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm text-text-secondary">
              This keeps the interruption captured without forcing a context switch.
            </p>
          </div>
        </div>
      </div>
    );
  };

  const renderSetupStep = () => {
    const setupBenefits = [
      "Read the screenshot",
      "Pull out the useful context",
      "Create a task only when it matters",
    ];
    const activeModel = MODEL_OPTIONS.find((option) => option.value === selectedModel) || MODEL_OPTIONS[0];
    const approxSpend = getApproxSpendSummary(activeModel.value);

    return (
      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-xs font-medium uppercase tracking-[0.18em] text-amber-200">
            <span className="h-2 w-2 rounded-full bg-amber-200" />
            Required setup
          </div>

          <div>
            <h2 className="text-2xl font-bold text-text-primary md:text-3xl">Add your OpenAI API key.</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-text-secondary">
              This lets Afterthought understand the screenshot and decide what is worth saving as a task.
            </p>
          </div>

          <div className="rounded-3xl border border-border-subtle bg-bg-secondary/80 p-4">
            <h3 className="text-sm font-semibold text-text-primary">What the key enables</h3>
            <div className="mt-3 space-y-2">
              {setupBenefits.map((benefit) => (
                <div key={benefit} className="flex items-start gap-3">
                  <div className="mt-0.5 h-2.5 w-2.5 flex-shrink-0 rounded-full bg-accent" />
                  <p className="text-sm text-text-secondary">{benefit}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-border-subtle bg-bg-secondary/80 p-4">
          <div className="space-y-4">
            <div className="rounded-2xl border border-border-subtle bg-bg-primary/60 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-text-primary">{activeModel.label}</p>
                {hasSavedApiKey && (
                  <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-200">
                    API key already configured
                  </span>
                )}
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-tertiary">Why this model</p>
                  <p className="mt-1 text-sm text-text-secondary">{activeModel.helper}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-tertiary">Typical spend</p>
                  <p className="mt-1 text-sm font-semibold text-text-primary">{approxSpend}</p>
                  <p className="mt-0.5 text-xs text-text-tertiary">Rough estimate for normal screenshots.</p>
                </div>
              </div>
            </div>

            <p className="text-sm text-text-secondary">
              {hasSavedApiKey
                ? "A key is already saved. Continue, or paste a new one to replace it."
                : "Paste your key below and test it once."}
            </p>

            <div>
              <label htmlFor="onboarding-api-key" className="mb-2 block text-sm font-medium text-text-secondary">
                OpenAI API key
              </label>
              <input
                type="password"
                id="onboarding-api-key"
                value={apiKey}
                onChange={(event) => {
                  setApiKey(event.target.value);
                  setApiKeyError(null);
                  setApiKeyValid(false);
                }}
                placeholder={hasSavedApiKey ? "Paste a new key only if you want to replace the saved one" : "sk-..."}
                className="input"
                disabled={validating}
                autoFocus
              />
              {apiKeyError && (
                <p className="mt-2 text-sm text-error">
                  {apiKeyError}
                  {hasSavedApiKey ? " Your existing saved key is still active." : ""}
                </p>
              )}
              {apiKeyValid && (
                <p className="mt-2 text-sm text-success">Validated and saved. You can continue.</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => void testAndSaveApiKey()}
              disabled={validating || !apiKey.trim()}
              className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
            >
              {validating ? "Testing key..." : hasSavedApiKey ? "Validate and replace saved key" : "Test and save key"}
            </button>

            <div className="rounded-2xl border border-border-subtle bg-bg-primary/60 p-3">
              <p className="text-sm text-text-secondary">
                Need a key? Create one at{" "}
                <a
                  href="https://platform.openai.com/api-keys"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent hover:underline"
                >
                  platform.openai.com/api-keys
                </a>
                .
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderCaptureStep = () => {
    const displayedFolder = watchedFolder || getFallbackScreenshotPath(platform);

    return (
      <div className="grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-medium uppercase tracking-[0.18em] text-emerald-200">
            <span className="h-2 w-2 rounded-full bg-emerald-200" />
            Ready to capture
          </div>

          <div>
            <h2 className="text-2xl font-bold text-text-primary md:text-3xl">Take your first screenshot.</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-text-secondary">
              Use the built-in snipping tool or your system shortcut. The review prompt will do the rest.
            </p>
          </div>

          <div className="rounded-3xl border border-border-subtle bg-bg-secondary/80 p-4">
            <p className="text-sm font-semibold text-text-primary">Choose one way to start</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div className="rounded-2xl border border-border-subtle bg-bg-primary/60 p-3">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-tertiary">Built-in snip</p>
                <kbd className="mt-2 block text-lg font-semibold text-emerald-200">{snippingShortcut}</kbd>
              </div>
              <div className="rounded-2xl border border-border-subtle bg-bg-primary/60 p-3">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-tertiary">{platform} shortcut</p>
                <kbd className="mt-2 block text-lg font-semibold text-emerald-200">{getScreenshotShortcut(platform)}</kbd>
              </div>
            </div>
            <div className="mt-3 rounded-2xl border border-border-subtle bg-bg-primary/60 p-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-tertiary">Watched folder</p>
              <p className="mt-1 break-all font-mono text-sm text-text-secondary">{displayedFolder}</p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-3xl border border-border-subtle bg-bg-secondary/80 p-4">
            <h3 className="text-sm font-semibold text-text-primary">What happens next</h3>
            <p className="mt-2 text-sm text-text-secondary">
              The review prompt opens, you confirm the capture, and Afterthought files it into Tasks, Vault, and Search.
            </p>
          </div>
        </div>
      </div>
    );
  };

  const renderStepContent = () => {
    switch (currentStep) {
      case 0:
        return renderValueStep();
      case 1:
        return renderSetupStep();
      case 2:
        return renderCaptureStep();
      default:
        return null;
    }
  };

  const nextButtonLabel = currentStep === totalSteps - 1 ? "Open workspace" : "Continue";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[radial-gradient(circle_at_top,rgba(30,41,59,0.45),rgba(0,0,0,0.92))] p-4">
      <div className="flex max-h-[94vh] w-full max-w-6xl overflow-hidden rounded-[30px] border border-border-emphasis bg-bg-elevated shadow-modal animate-scale-in">
        <aside className="hidden w-[280px] flex-col border-r border-border-subtle bg-[linear-gradient(180deg,rgba(8,47,73,0.95),rgba(10,10,10,0.9))] p-5 lg:flex">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#0ea5e9,#6366f1)] shadow-glow">
                <img src="/icon.png" alt="Afterthought" className="h-7 w-7 object-contain" />
              </div>
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.18em] text-sky-200">Afterthought</p>
                <p className="text-sm text-sky-100/80">First-run setup</p>
              </div>
            </div>

            <div className="mt-8 space-y-2.5">
              {ONBOARDING_STEPS.map((step, index) => {
                const isActive = index === currentStep;
                const isComplete = index < currentStep;

                return (
                  <button
                    key={step.label}
                    type="button"
                    onClick={() => navigateToStep(index)}
                    className={`w-full rounded-2xl border px-4 py-3 text-left transition-all ${
                      isActive
                        ? "border-sky-300/40 bg-sky-300/10"
                        : isComplete
                          ? "border-emerald-400/25 bg-emerald-400/8"
                          : "border-white/8 bg-black/10 hover:border-white/15 hover:bg-black/15"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-100/70">{step.eyebrow}</p>
                        <p className="mt-1 text-sm font-medium text-white">{step.label}</p>
                      </div>
                      <div
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                          isComplete ? "bg-emerald-400/20 text-emerald-200" : isActive ? "bg-sky-300/20 text-sky-100" : "bg-white/10 text-sky-100/70"
                        }`}
                      >
                        {index + 1}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-white/8 bg-black/15 p-3">
            <p className="text-sm font-medium text-white">This should take under 2 minutes.</p>
            <p className="mt-1 text-sm text-sky-100/70">
              Set the key. Take one screenshot. Done.
            </p>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="border-b border-border-subtle px-5 py-3 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-text-tertiary">
                  Step {currentStep + 1} of {totalSteps}
                </p>
              </div>

              <button
                type="button"
                onClick={onSkip}
                className="flex-shrink-0 rounded-full border border-border-subtle px-3 py-1.5 text-sm text-text-secondary transition-colors hover:text-text-primary"
                title="Skip onboarding (Esc)"
              >
                Skip
              </button>
            </div>

            <div className="mt-4 lg:hidden">
              <div className="flex items-center gap-2">
                {ONBOARDING_STEPS.map((step, index) => (
                  <button
                    key={step.label}
                    type="button"
                    onClick={() => navigateToStep(index)}
                    className={`h-2.5 flex-1 rounded-full transition-all ${index <= currentStep ? "bg-accent" : "bg-bg-tertiary"}`}
                    aria-label={`Go to ${step.label}`}
                  />
                ))}
              </div>
              <p className="mt-2 text-xs text-text-tertiary">
                Step {currentStep + 1} of {totalSteps}
              </p>
            </div>
          </div>

          <div ref={contentRef} className="flex-1 overflow-y-auto px-5 py-4 sm:px-6">
            {renderStepContent()}
          </div>

          <div className="border-t border-border-subtle px-5 py-3 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-xs text-text-tertiary">
                <span>Esc skips</span>
                <span className="text-border-emphasis">/</span>
                <span>Enter continues when the step is ready</span>
              </div>

              <div className="flex items-center gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={handlePrevious}
                  disabled={currentStep === 0}
                  className="btn-secondary disabled:cursor-not-allowed disabled:opacity-30"
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={!canProceedFromStep(currentStep)}
                  className="btn-primary min-w-[140px] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {nextButtonLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
