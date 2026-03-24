import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";

interface OnboardingProps {
  onComplete: () => void;
  onSkip: () => void;
}

export default function Onboarding({ onComplete, onSkip }: OnboardingProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [apiKey, setApiKey] = useState("");
  const [validating, setValidating] = useState(false);
  const [apiKeyValid, setApiKeyValid] = useState(false);
  const [apiKeyError, setApiKeyError] = useState<string | null>(null);
  const [platform, setPlatform] = useState<"Windows" | "macOS" | "Linux">("Windows");
  const contentRef = useRef<HTMLDivElement>(null);

  const totalSteps = 8;

  useEffect(() => {
    // Detect platform
    const detectPlatform = async () => {
      try {
        const os = await invoke<string>("get_platform");
        if (os === "darwin") {
          setPlatform("macOS");
        } else if (os === "linux") {
          setPlatform("Linux");
        } else {
          setPlatform("Windows");
        }
      } catch {
        // Default to Windows if detection fails
        setPlatform("Windows");
      }
    };
    detectPlatform();
  }, []);

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onSkip();
      } else if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        // Only on last step or if API key is validated
        if (currentStep === totalSteps - 1 || (currentStep === 5 && apiKeyValid)) {
          handleNext();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentStep, apiKeyValid, onSkip]);

  // Scroll to top when step changes
  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [currentStep]);

  const handleNext = () => {
    if (currentStep < totalSteps - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      // Last step - complete onboarding
      onComplete();
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const testAndSaveApiKey = async () => {
    if (!apiKey.trim()) {
      setApiKeyError("Please enter an API key");
      return;
    }

    setValidating(true);
    setApiKeyError(null);

    try {
      // Validate API key format first
      const isValidFormat = await invoke<boolean>("validate_api_key", { apiKey });
      if (!isValidFormat) {
        setApiKeyError("Invalid format (should start with 'sk-')");
        setValidating(false);
        return;
      }

      // Make an actual API call to OpenAI to test the key
      const isValid = await invoke<boolean>("test_api_key", { apiKey });
      if (isValid) {
        // Auto-save if valid
        await invoke("update_settings", {
          apiKey,
          watchedFolders: null,
        });
        setApiKeyValid(true);
        setApiKeyError(null);
      } else {
        setApiKeyError("Invalid API key. Please check and try again.");
        setApiKeyValid(false);
      }
    } catch (error) {
      setApiKeyError(`Validation failed: ${error}`);
      setApiKeyValid(false);
    } finally {
      setValidating(false);
    }
  };

  const getScreenshotShortcut = () => {
    switch (platform) {
      case "macOS":
        return "⌘ + Shift + 4";
      case "Linux":
        return "PrtScn or Shift + PrtScn";
      default:
        return "Win + Shift + S or Win + PrtScn";
    }
  };

  const getDefaultScreenshotPath = () => {
    switch (platform) {
      case "macOS":
        return "~/Desktop";
      case "Linux":
        return "~/Pictures";
      default:
        return "Pictures\\Screenshots";
    }
  };

  const canProceedFromStep = (step: number): boolean => {
    if (step === 5) {
      // API key step - can only proceed if validated
      return apiKeyValid;
    }
    return true;
  };

  const renderStep = () => {
    switch (currentStep) {
      case 0:
        // Welcome - Brief introduction
        return (
          <div className="text-center max-w-xl mx-auto flex flex-col items-center justify-center min-h-[400px]">
            <div className="mb-8">
              {/* App Icon */}
              <div className="w-24 h-24 mx-auto mb-6">
                <img
                  src="/icon.png"
                  alt="Afterthought"
                  className="w-full h-full object-contain"
                  onError={(e) => {
                    // Fallback to gradient with camera icon if image fails to load
                    const target = e.target as HTMLImageElement;
                    target.style.display = 'none';
                    target.parentElement!.innerHTML = `
                      <div class="w-24 h-24 rounded-2xl bg-gradient-to-br from-[#667eea] to-[#764ba2] flex items-center justify-center shadow-2xl">
                        <svg class="w-12 h-12 text-white" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24" stroke="currentColor">
                          <path d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                          <path d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                      </div>
                    `;
                  }}
                />
              </div>

              <h1 className="text-5xl font-bold text-text-primary mb-4">
                Welcome to Afterthought
              </h1>

              <p className="text-xl text-text-secondary mb-8 leading-relaxed max-w-md mx-auto">
                Your second brain that never forgets.
              </p>

              <div className="inline-flex items-center gap-2 px-4 py-2 bg-accent/10 border border-accent/20 rounded-full">
                <svg className="w-4 h-4 text-accent" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                  <path d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="text-sm text-text-secondary">
                  We'll show you how it works in the next steps
                </span>
              </div>
            </div>
          </div>
        );

      case 1:
        // The Problem - Compact grid layout
        return (
          <div className="max-w-3xl mx-auto">
            <div className="text-center mb-6">
              <h2 className="text-3xl font-bold text-text-primary mb-2">
                The Problem: Context Switching
              </h2>
              <p className="text-base text-text-secondary">
                You're in deep work, then this happens...
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-3 mb-4">
              {/* Engineer scenario */}
              <div className="bg-gradient-to-br from-red-500/10 to-orange-500/10 border border-red-500/20 rounded-lg p-3">
                <div className="flex items-center gap-2 mb-2">
                  <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-red-500/20 flex items-center justify-center">
                    <svg className="w-5 h-5 text-red-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                    </svg>
                  </div>
                  <span className="text-xs px-2 py-0.5 bg-red-500/20 text-red-400 rounded font-medium">Engineer</span>
                </div>
                <h3 className="text-sm font-bold text-text-primary mb-1">
                  Debugging interrupted
                </h3>
                <p className="text-xs text-text-secondary leading-snug">
                  Slack ping about an error. You switch. 20 min later, your mental model is gone.
                </p>
              </div>

              {/* Founder scenario */}
              <div className="bg-gradient-to-br from-purple-500/10 to-pink-500/10 border border-purple-500/20 rounded-lg p-3">
                <div className="flex items-center gap-2 mb-2">
                  <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center">
                    <svg className="w-5 h-5 text-purple-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                  </div>
                  <span className="text-xs px-2 py-0.5 bg-purple-500/20 text-purple-400 rounded font-medium">Founder</span>
                </div>
                <h3 className="text-sm font-bold text-text-primary mb-1">
                  Demo breaks mid-pitch
                </h3>
                <p className="text-xs text-text-secondary leading-snug">
                  Error during investor call. Can't stop to debug. Later, can't reproduce it.
                </p>
              </div>

              {/* PM scenario */}
              <div className="bg-gradient-to-br from-blue-500/10 to-cyan-500/10 border border-blue-500/20 rounded-lg p-3">
                <div className="flex items-center gap-2 mb-2">
                  <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center">
                    <svg className="w-5 h-5 text-blue-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                    </svg>
                  </div>
                  <span className="text-xs px-2 py-0.5 bg-blue-500/20 text-blue-400 rounded font-medium">PM</span>
                </div>
                <h3 className="text-sm font-bold text-text-primary mb-1">
                  Too many screens to track
                </h3>
                <p className="text-xs text-text-secondary leading-snug">
                  12 screens in design review. You spot 4 issues. Scribble notes. Two weeks later: "What were those?"
                </p>
              </div>

              {/* Support scenario */}
              <div className="bg-gradient-to-br from-green-500/10 to-emerald-500/10 border border-green-500/20 rounded-lg p-3">
                <div className="flex items-center gap-2 mb-2">
                  <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-green-500/20 flex items-center justify-center">
                    <svg className="w-5 h-5 text-green-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z" />
                    </svg>
                  </div>
                  <span className="text-xs px-2 py-0.5 bg-green-500/20 text-green-400 rounded font-medium">Support</span>
                </div>
                <h3 className="text-sm font-bold text-text-primary mb-1">
                  Too many customer issues
                </h3>
                <p className="text-xs text-text-secondary leading-snug">
                  15 tickets pile up. "I'll come back to this." It gets buried. Customer follows up 3 days later.
                </p>
              </div>
            </div>

            <div className="p-4 bg-gradient-to-br from-red-500/5 to-orange-500/5 border-2 border-red-500/20 rounded-xl text-center">
              <p className="text-sm text-text-primary font-bold">
                Result: Lost focus + Dropped balls
              </p>
              <p className="text-xs text-text-secondary mt-1">
                Context switching costs <span className="font-semibold text-text-primary">23 minutes</span> per interruption
              </p>
            </div>
          </div>
        );

      case 2:
        // The Solution - Compact grid layout
        return (
          <div className="max-w-3xl mx-auto">
            <div className="text-center mb-6">
              <h2 className="text-3xl font-bold text-text-primary mb-2">
                The Solution: Capture Without Context Switch
              </h2>
              <p className="text-base text-text-secondary">
                Same scenarios. Different outcome.
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-3 mb-4">
              {/* Engineer solution */}
              <div className="bg-gradient-to-br from-blue-500/10 to-cyan-500/10 border border-blue-500/20 rounded-lg p-3">
                <div className="flex items-center gap-2 mb-2">
                  <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center">
                    <svg className="w-5 h-5 text-blue-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <span className="text-xs px-2 py-0.5 bg-red-500/20 text-red-400 rounded font-medium">Engineer</span>
                </div>
                <h3 className="text-sm font-bold text-text-primary mb-1">
                  Screenshot. Stay in flow.
                </h3>
                <p className="text-xs text-text-secondary leading-snug">
                  <span className="font-semibold text-text-primary">2 seconds.</span> Error captured. Task created. You never leave your debugger.
                </p>
              </div>

              {/* Founder solution */}
              <div className="bg-gradient-to-br from-purple-500/10 to-violet-500/10 border border-purple-500/20 rounded-lg p-3">
                <div className="flex items-center gap-2 mb-2">
                  <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center">
                    <svg className="w-5 h-5 text-purple-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <span className="text-xs px-2 py-0.5 bg-purple-500/20 text-purple-400 rounded font-medium">Founder</span>
                </div>
                <h3 className="text-sm font-bold text-text-primary mb-1">
                  Screenshot. Keep pitching.
                </h3>
                <p className="text-xs text-text-secondary leading-snug">
                  <span className="font-semibold text-text-primary">One keystroke.</span> Error saved with full details. Your pitch momentum stays intact.
                </p>
              </div>

              {/* PM solution */}
              <div className="bg-gradient-to-br from-cyan-500/10 to-sky-500/10 border border-cyan-500/20 rounded-lg p-3">
                <div className="flex items-center gap-2 mb-2">
                  <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-cyan-500/20 flex items-center justify-center">
                    <svg className="w-5 h-5 text-cyan-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <span className="text-xs px-2 py-0.5 bg-blue-500/20 text-blue-400 rounded font-medium">PM</span>
                </div>
                <h3 className="text-sm font-bold text-text-primary mb-1">
                  Screenshot each screen. Stay focused.
                </h3>
                <p className="text-xs text-text-secondary leading-snug">
                  All 4 UX issues captured with context. You listen and stay engaged. No messy notes.
                </p>
              </div>

              {/* Support solution */}
              <div className="bg-gradient-to-br from-emerald-500/10 to-green-500/10 border border-emerald-500/20 rounded-lg p-3">
                <div className="flex items-center gap-2 mb-2">
                  <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                    <svg className="w-5 h-5 text-emerald-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <span className="text-xs px-2 py-0.5 bg-green-500/20 text-green-400 rounded font-medium">Support</span>
                </div>
                <h3 className="text-sm font-bold text-text-primary mb-1">
                  Screenshot. Triage without fear.
                </h3>
                <p className="text-xs text-text-secondary leading-snug">
                  <span className="font-semibold text-text-primary">15 screenshots = 15 tasks</span> with smart reminders. Nothing gets buried.
                </p>
              </div>
            </div>

            <div className="p-4 bg-gradient-to-br from-accent/5 to-blue-500/5 border-2 border-accent/20 rounded-xl">
              <div className="grid grid-cols-3 gap-3 text-center">
                <div>
                  <p className="text-sm font-bold text-text-primary">2 Sec</p>
                  <p className="text-xs text-text-tertiary">Capture</p>
                </div>
                <div>
                  <p className="text-sm font-bold text-text-primary">Zero</p>
                  <p className="text-xs text-text-tertiary">Context Switch</p>
                </div>
                <div>
                  <p className="text-sm font-bold text-text-primary">Nothing</p>
                  <p className="text-xs text-text-tertiary">Forgotten</p>
                </div>
              </div>
            </div>
          </div>
        );

      case 3:
        // How It Works - Compact version
        return (
          <div className="max-w-3xl mx-auto">
            <div className="text-center mb-6">
              <h2 className="text-3xl font-bold text-text-primary mb-2">
                How It Works
              </h2>
              <p className="text-base text-text-secondary">
                Screenshot to organized task in 3 simple steps
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-3 mb-4">
              {/* Step 1 */}
              <div className="bg-gradient-to-br from-blue-500/10 to-cyan-500/10 border border-blue-500/20 rounded-lg p-4">
                <div className="w-10 h-10 rounded-lg bg-blue-500/20 flex items-center justify-center mb-3">
                  <div className="text-xl font-bold text-blue-500">1</div>
                </div>
                <h3 className="text-sm font-bold text-text-primary mb-2">
                  Take Screenshot
                </h3>
                <p className="text-xs text-text-secondary mb-3">
                  Popup appears instantly. Press Enter to save or add notes for smarter tasks.
                </p>
                <div className="bg-bg-elevated border border-border-subtle rounded p-2 text-xs text-text-tertiary">
                  Optional: Add "remind in 2 hours" or links
                </div>
              </div>

              {/* Step 2 */}
              <div className="bg-gradient-to-br from-purple-500/10 to-pink-500/10 border border-purple-500/20 rounded-lg p-4">
                <div className="w-10 h-10 rounded-lg bg-purple-500/20 flex items-center justify-center mb-3">
                  <div className="text-xl font-bold text-purple-500">2</div>
                </div>
                <h3 className="text-sm font-bold text-text-primary mb-2">
                  AI Reads Everything
                </h3>
                <p className="text-xs text-text-secondary mb-3">
                  While you keep working, GPT-5.4 Nano processes your screenshot in the background.
                </p>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-text-secondary">
                    <div className="w-1.5 h-1.5 rounded-full bg-purple-500"></div>
                    <span>Extracts text</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-text-secondary">
                    <div className="w-1.5 h-1.5 rounded-full bg-purple-500"></div>
                    <span>Finds action items</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-text-secondary">
                    <div className="w-1.5 h-1.5 rounded-full bg-purple-500"></div>
                    <span>Sets reminders</span>
                  </div>
                </div>
              </div>

              {/* Step 3 */}
              <div className="bg-gradient-to-br from-emerald-500/10 to-green-500/10 border border-emerald-500/20 rounded-lg p-4">
                <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center mb-3">
                  <div className="text-xl font-bold text-emerald-500">3</div>
                </div>
                <h3 className="text-sm font-bold text-text-primary mb-2">
                  Tasks Auto-Created
                </h3>
                <p className="text-xs text-text-secondary mb-3">
                  Tasks appear in your dashboard with notifications. Everything is searchable forever.
                </p>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-text-secondary">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div>
                    <span>Get notified</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-text-secondary">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div>
                    <span>Search anytime</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-text-secondary">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div>
                    <span>Stays on device</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 bg-gradient-to-br from-accent/5 to-accent/10 border border-accent/20 rounded-xl text-center">
              <p className="text-sm text-text-primary">
                <span className="font-bold">No context switching.</span> Nothing forgotten. <span className="font-bold">Stay in your flow.</span>
              </p>
            </div>
          </div>
        );

      case 4:
        // Vault & Search - Compact version
        return (
          <div className="max-w-3xl mx-auto">
            <div className="text-center mb-6">
              <h2 className="text-3xl font-bold text-text-primary mb-2">
                Semantic Search: Find Anything
              </h2>
              <p className="text-base text-text-secondary">
                Everything you capture is instantly searchable. Forever.
              </p>
            </div>

            {/* Search demo */}
            <div className="bg-gradient-to-br from-purple-500/10 to-indigo-500/10 border border-purple-500/20 rounded-xl p-4 mb-4">
              <div className="flex items-center gap-2 p-3 bg-bg-elevated rounded-lg border border-accent/30 mb-3">
                <svg className="w-5 h-5 text-accent flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                  <path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <input
                  type="text"
                  value="What did Sarah say about the newsfeed?"
                  disabled
                  className="flex-1 bg-transparent text-sm text-text-primary outline-none"
                />
                <kbd className="px-2 py-1 text-xs bg-bg-tertiary border border-border-subtle rounded">Ctrl+K</kbd>
              </div>
              <div className="text-xs text-success flex items-center gap-2 px-3">
                <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                  <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>Found 2 screenshots from Sarah about newsfeed</span>
              </div>
            </div>

            {/* Key features grid */}
            <div className="grid md:grid-cols-3 gap-3 mb-4">
              <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-3 text-center">
                <div className="w-10 h-10 mx-auto rounded-lg bg-blue-500/10 flex items-center justify-center mb-2">
                  <svg className="w-5 h-5 text-blue-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                    <path d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
                <h4 className="text-sm font-bold text-text-primary mb-1">By Date</h4>
                <p className="text-xs text-text-tertiary">"Last week's screenshots"</p>
              </div>

              <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-3 text-center">
                <div className="w-10 h-10 mx-auto rounded-lg bg-purple-500/10 flex items-center justify-center mb-2">
                  <svg className="w-5 h-5 text-purple-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                    <path d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </div>
                <h4 className="text-sm font-bold text-text-primary mb-1">By Person</h4>
                <p className="text-xs text-text-tertiary">"Feedback from Sarah"</p>
              </div>

              <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-3 text-center">
                <div className="w-10 h-10 mx-auto rounded-lg bg-green-500/10 flex items-center justify-center mb-2">
                  <svg className="w-5 h-5 text-green-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                    <path d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                  </svg>
                </div>
                <h4 className="text-sm font-bold text-text-primary mb-1">By Topic</h4>
                <p className="text-xs text-text-tertiary">"Bug reports"</p>
              </div>
            </div>

            {/* Custom categories grid */}
            <div className="bg-bg-tertiary border border-border-subtle rounded-xl p-4">
              <h4 className="text-sm font-bold text-text-primary mb-3">Create Custom Categories:</h4>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center gap-2 p-2 bg-bg-elevated rounded-lg">
                  <div className="w-2 h-2 rounded-full bg-blue-500 flex-shrink-0"></div>
                  <span className="text-xs text-text-secondary">Bug Reports</span>
                </div>
                <div className="flex items-center gap-2 p-2 bg-bg-elevated rounded-lg">
                  <div className="w-2 h-2 rounded-full bg-green-500 flex-shrink-0"></div>
                  <span className="text-xs text-text-secondary">Design Ideas</span>
                </div>
                <div className="flex items-center gap-2 p-2 bg-bg-elevated rounded-lg">
                  <div className="w-2 h-2 rounded-full bg-purple-500 flex-shrink-0"></div>
                  <span className="text-xs text-text-secondary">Meeting Notes</span>
                </div>
                <div className="flex items-center gap-2 p-2 bg-bg-elevated rounded-lg">
                  <div className="w-2 h-2 rounded-full bg-orange-500 flex-shrink-0"></div>
                  <span className="text-xs text-text-secondary">Receipts</span>
                </div>
              </div>
            </div>
          </div>
        );

      case 5:
        // API Key Setup (Required) - Compact version
        return (
          <div className="max-w-lg mx-auto">
            <div className="text-center mb-6">
              <div className="w-14 h-14 mx-auto rounded-xl bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center mb-3 shadow-lg">
                <svg className="w-7 h-7 text-white" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                  <path d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                </svg>
              </div>
              <h2 className="text-2xl font-bold text-text-primary mb-2">
                Setup: OpenAI API Key
              </h2>
              <p className="text-sm text-text-secondary">
                GPT-5.4 Nano powers the default AI flow because it is the latest cost-efficient fit for screenshot analysis.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="onboarding-api-key" className="block text-sm font-medium text-text-secondary mb-2">
                  OpenAI API Key
                </label>
                <input
                  type="password"
                  id="onboarding-api-key"
                  value={apiKey}
                  onChange={(e) => {
                    setApiKey(e.target.value);
                    setApiKeyError(null);
                    setApiKeyValid(false);
                  }}
                  placeholder="sk-..."
                  className="input"
                  disabled={validating || apiKeyValid}
                  autoFocus
                />
                {apiKeyError && (
                  <p className="mt-2 text-sm text-error">{apiKeyError}</p>
                )}
                {apiKeyValid && (
                  <p className="mt-2 text-sm text-success flex items-center gap-1">
                    <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Validated and saved!
                  </p>
                )}
              </div>

              <button
                onClick={testAndSaveApiKey}
                disabled={validating || !apiKey.trim() || apiKeyValid}
                className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {validating ? (
                  <span className="flex items-center justify-center gap-2">
                    <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></div>
                    Testing...
                  </span>
                ) : apiKeyValid ? (
                  <span className="flex items-center justify-center gap-2">
                    <svg className="w-5 h-5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Validated
                  </span>
                ) : (
                  "Test & Save API Key"
                )}
              </button>

              <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4">
                <div className="mb-3">
                  <h4 className="text-sm font-bold text-text-primary mb-2">Get an API key (2 minutes):</h4>
                  <div className="space-y-1.5 text-xs text-text-secondary">
                    <div className="flex gap-2">
                      <span className="font-bold text-accent">1.</span>
                      <span>Visit <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">platform.openai.com/api-keys</a></span>
                    </div>
                    <div className="flex gap-2">
                      <span className="font-bold text-accent">2.</span>
                      <span>Sign up/log in (free)</span>
                    </div>
                    <div className="flex gap-2">
                      <span className="font-bold text-accent">3.</span>
                      <span>Click "Create new secret key"</span>
                    </div>
                    <div className="flex gap-2">
                      <span className="font-bold text-accent">4.</span>
                      <span>Copy & paste above</span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-border-subtle">
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="flex flex-col items-center gap-1">
                      <svg className="w-4 h-4 text-emerald-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                        <path d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span className="text-text-tertiary">Pay per use</span>
                    </div>
                    <div className="flex flex-col items-center gap-1">
                      <svg className="w-4 h-4 text-emerald-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                        <path d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                      <span className="text-text-tertiary">5-10 sec</span>
                    </div>
                    <div className="flex flex-col items-center gap-1">
                      <svg className="w-4 h-4 text-emerald-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                        <path d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                      </svg>
                      <span className="text-text-tertiary">You control</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );

      case 6:
        // Key Features Tour
        return (
          <div className="max-w-2xl mx-auto">
            <div className="text-center mb-5">
              <h2 className="text-2xl font-bold text-text-primary mb-2">
                Quick Tour: Your Workspace
              </h2>
              <p className="text-sm text-text-secondary">
                Three main areas, all keyboard accessible
              </p>
            </div>

            <div className="grid gap-3">
              {/* Vault */}
              <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4 hover:border-accent/30 transition-all">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center flex-shrink-0">
                    <svg className="w-5 h-5 text-blue-500" viewBox="0 0 24 24" fill="none">
                      <rect x="5" y="4" width="14" height="14" rx="1.5" stroke="currentColor" strokeWidth="2" opacity="0.4"/>
                      <rect x="4" y="6" width="14" height="14" rx="1.5" stroke="currentColor" strokeWidth="2" opacity="0.7"/>
                      <rect x="6" y="8" width="14" height="14" rx="1.5" stroke="currentColor" strokeWidth="2"/>
                    </svg>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-base font-bold text-text-primary mb-1">Vault</h3>
                    <p className="text-xs text-text-secondary">
                      All screenshots organized by category. Browse, filter, search instantly.
                    </p>
                  </div>
                </div>
              </div>

              {/* Tasks */}
              <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4 hover:border-accent/30 transition-all">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-green-500/10 flex items-center justify-center flex-shrink-0">
                    <svg className="w-5 h-5 text-green-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-base font-bold text-text-primary mb-1">Tasks</h3>
                    <p className="text-xs text-text-secondary">
                      AI-extracted action items with priorities and reminders. One click to complete.
                    </p>
                  </div>
                </div>
              </div>

              {/* Search */}
              <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4 hover:border-accent/30 transition-all">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center flex-shrink-0">
                    <svg className="w-5 h-5 text-purple-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-base font-bold text-text-primary mb-1">
                      Semantic Search
                      <kbd className="ml-2 px-1.5 py-0.5 text-xs bg-bg-elevated border border-border-subtle rounded">Ctrl+K</kbd>
                    </h3>
                    <p className="text-xs text-text-secondary">
                      Find anything instantly. AI understands context, not just keywords.
                    </p>
                  </div>
                </div>
              </div>

              {/* Keyboard Shortcuts */}
              <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4 hover:border-accent/30 transition-all">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-orange-500/10 flex items-center justify-center flex-shrink-0">
                    <svg className="w-5 h-5 text-orange-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <rect x="2" y="5" width="20" height="14" rx="2" />
                      <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" strokeWidth="2" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-base font-bold text-text-primary mb-1">
                      Keyboard Shortcuts
                      <kbd className="ml-2 px-1.5 py-0.5 text-xs bg-bg-elevated border border-border-subtle rounded">?</kbd>
                    </h3>
                    <p className="text-xs text-text-secondary">
                      Mouse-free navigation. Press <kbd className="px-1.5 py-0.5 text-xs bg-bg-elevated border border-border-subtle rounded">?</kbd> for the full list.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );

      case 7:
        // Ready for Your First Win
        return (
          <div className="text-center max-w-2xl mx-auto">
            <div className="mb-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-gradient-to-br from-green-400 to-green-600 flex items-center justify-center mb-3 shadow-lg">
                <svg className="w-8 h-8 text-white" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                  <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h2 className="text-2xl font-bold text-text-primary mb-1">
                You're ready to start
              </h2>
              <p className="text-sm text-text-secondary">
                Take your first screenshot and see it in action
              </p>
            </div>

            <div className="space-y-3 text-left">
              {/* Screenshot shortcuts */}
              <div className="bg-gradient-to-br from-green-500/10 to-emerald-500/10 border border-green-500/30 rounded-lg p-4">
                <h3 className="text-sm font-bold text-text-primary mb-3 text-center">Take a Screenshot</h3>

                {platform === "Windows" ? (
                  <div className="space-y-3">
                    {/* Option 1: Snipping Tool */}
                    <div className="bg-bg-elevated rounded-lg p-3 border border-border-subtle">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-medium text-text-secondary">Snipping Tool</span>
                        <span className="text-[10px] px-1.5 py-0.5 bg-green-500/20 text-green-500 rounded font-medium">Recommended</span>
                      </div>
                      <kbd className="text-lg font-mono text-green-500 font-bold">Win + Shift + S</kbd>
                      <p className="text-[10px] text-text-tertiary mt-1">Capture specific area</p>
                    </div>

                    {/* Option 2: Full Screen */}
                    <div className="bg-bg-elevated rounded-lg p-3 border border-border-subtle">
                      <div className="text-xs font-medium text-text-secondary mb-1">Full Screen</div>
                      <kbd className="text-lg font-mono text-accent font-bold">Win + PrtScn</kbd>
                      <p className="text-[10px] text-text-tertiary mt-1">Capture entire screen</p>
                    </div>
                  </div>
                ) : (
                  <div className="bg-bg-elevated border border-border-subtle rounded-lg p-3 text-center">
                    <kbd className="text-xl font-mono text-green-500 font-bold">{getScreenshotShortcut()}</kbd>
                    <p className="text-xs text-text-tertiary mt-2">
                      Saves to: <code className="font-mono text-[10px]">{getDefaultScreenshotPath()}</code>
                    </p>
                  </div>
                )}

                {platform === "Windows" && (
                  <p className="text-[10px] text-text-tertiary text-center mt-2">
                    💡 Customize watched folders in Settings
                  </p>
                )}
              </div>

              {/* What happens */}
              <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-3">
                <h4 className="text-xs font-semibold text-text-primary mb-2">What happens next:</h4>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs">
                    <div className="w-4 h-4 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0">
                      <span className="text-[10px] font-bold text-accent">1</span>
                    </div>
                    <span className="text-text-secondary">Popup appears → Press Enter or add notes</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <div className="w-4 h-4 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0">
                      <span className="text-[10px] font-bold text-accent">2</span>
                    </div>
                    <span className="text-text-secondary">AI processes in the background within a few seconds</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <div className="w-4 h-4 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0">
                      <span className="text-[10px] font-bold text-accent">3</span>
                    </div>
                    <span className="text-text-secondary">Tasks created with reminders</span>
                  </div>
                </div>
              </div>

              <div className="text-center pt-1">
                <p className="text-xs text-text-tertiary">
                  Replay this tour anytime from Settings
                </p>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50">
      <div className="bg-bg-elevated border border-border-emphasis rounded-2xl shadow-2xl max-w-4xl w-full mx-4 max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header with Progress */}
        <div className="border-b border-border-subtle px-6 py-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-sm text-text-tertiary">
                Step {currentStep + 1} of {totalSteps}
              </span>
            </div>
            <button
              onClick={onSkip}
              className="text-sm text-text-tertiary hover:text-text-secondary transition-colors"
              title="Skip onboarding (Esc)"
            >
              Skip
            </button>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2 bg-bg-tertiary rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#667eea] to-[#764ba2] transition-all duration-300 ease-out"
              style={{ width: `${((currentStep + 1) / totalSteps) * 100}%` }}
            />
          </div>
        </div>

        {/* Content */}
        <div ref={contentRef} className="flex-1 overflow-y-auto px-6 py-8">
          {renderStep()}
        </div>

        {/* Footer with Navigation */}
        <div className="border-t border-border-subtle px-6 py-4 flex items-center justify-between">
          <button
            onClick={handlePrev}
            disabled={currentStep === 0}
            className="btn-secondary disabled:opacity-30 disabled:cursor-not-allowed"
          >
            ← Previous
          </button>

          <button
            onClick={handleNext}
            disabled={!canProceedFromStep(currentStep)}
            className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed min-w-[120px]"
          >
            {currentStep === totalSteps - 1 ? "Get Started" : "Continue →"}
          </button>
        </div>
      </div>
    </div>
  );
}
