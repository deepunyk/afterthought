import { useState, useEffect } from "react";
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

  const totalSteps = 7;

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
        if (currentStep === totalSteps - 1 || (currentStep === 4 && apiKeyValid)) {
          handleNext();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentStep, apiKeyValid, onSkip]);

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
        return "Win + PrtScn";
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
    if (step === 4) {
      // API key step - can only proceed if validated
      return apiKeyValid;
    }
    return true;
  };

  const renderStep = () => {
    switch (currentStep) {
      case 0:
        // The Problem - Hyper-targeted for founders/engineers/PMs/support
        return (
          <div className="text-center max-w-2xl mx-auto">
            <div className="mb-6">
              <h2 className="text-3xl font-bold text-text-primary mb-2">
                You're 3 hours into deep work...
              </h2>
              <p className="text-lg text-text-secondary">
                Then this happens:
              </p>
            </div>

            <div className="space-y-2.5 text-left">
              {/* Engineer scenario */}
              <div className="bg-gradient-to-br from-red-500/10 to-orange-500/10 border border-red-500/20 rounded-xl p-4 hover:border-red-500/40 transition-all">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-red-500/20 flex items-center justify-center">
                    <svg className="w-6 h-6 text-red-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1.5">
                      <h3 className="text-sm font-bold text-text-primary">
                        You're debugging a critical issue
                      </h3>
                      <span className="text-xs px-2 py-0.5 bg-red-500/20 text-red-400 rounded-md font-medium">Engineer</span>
                    </div>
                    <p className="text-xs text-text-secondary leading-relaxed">
                      Slack ping: "Hey can you look at this error screenshot real quick?" You context switch. 20 minutes later, you've forgotten your debugging mental model.
                    </p>
                  </div>
                </div>
              </div>

              {/* Founder scenario */}
              <div className="bg-gradient-to-br from-purple-500/10 to-pink-500/10 border border-purple-500/20 rounded-xl p-4 hover:border-purple-500/40 transition-all">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-purple-500/20 flex items-center justify-center">
                    <svg className="w-6 h-6 text-purple-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1.5">
                      <h3 className="text-sm font-bold text-text-primary">
                        Demo breaks during investor call
                      </h3>
                      <span className="text-xs px-2 py-0.5 bg-purple-500/20 text-purple-400 rounded-md font-medium">Founder</span>
                    </div>
                    <p className="text-xs text-text-secondary leading-relaxed">
                      Mid-pitch, your dashboard throws an error. You can't stop to debug. Awkwardly move on. Later, you can't reproduce it.
                    </p>
                  </div>
                </div>
              </div>

              {/* PM scenario */}
              <div className="bg-gradient-to-br from-blue-500/10 to-cyan-500/10 border border-blue-500/20 rounded-xl p-4 hover:border-blue-500/40 transition-all">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center">
                    <svg className="w-6 h-6 text-blue-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1.5">
                      <h3 className="text-sm font-bold text-text-primary">
                        Stakeholder screenshares Figma mockup
                      </h3>
                      <span className="text-xs px-2 py-0.5 bg-blue-500/20 text-blue-400 rounded-md font-medium">PM</span>
                    </div>
                    <p className="text-xs text-text-secondary leading-relaxed">
                      Design review call. They're flipping through 12 screens. You spot 4 UX issues. Frantically scribble notes. Two weeks later: "What were those issues?"
                    </p>
                  </div>
                </div>
              </div>

              {/* Support scenario */}
              <div className="bg-gradient-to-br from-green-500/10 to-emerald-500/10 border border-green-500/20 rounded-xl p-4 hover:border-green-500/40 transition-all">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-green-500/20 flex items-center justify-center">
                    <svg className="w-6 h-6 text-green-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1.5">
                      <h3 className="text-sm font-bold text-text-primary">
                        15 customer issues flood your inbox
                      </h3>
                      <span className="text-xs px-2 py-0.5 bg-green-500/20 text-green-400 rounded-md font-medium">Support</span>
                    </div>
                    <p className="text-xs text-text-secondary leading-relaxed">
                      Each one needs follow-up. You're triaging tickets. "I'll come back to this." It gets buried. Customer follows up 3 days later.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 p-4 bg-gradient-to-br from-red-500/5 to-orange-500/5 border-2 border-red-500/20 rounded-xl">
              <p className="text-sm text-text-primary text-center font-medium mb-1">
                You lose focus. <span className="font-bold text-accent">AND</span> you drop the ball.
              </p>
              <p className="text-xs text-text-secondary text-center">
                Context switching costs <span className="font-semibold text-text-primary">23 minutes</span> per interruption.
              </p>
            </div>
          </div>
        );

      case 1:
        // The Solution - Same energy as problem page
        return (
          <div className="max-w-2xl mx-auto">
            <div className="text-center mb-8">
              <h2 className="text-3xl font-bold text-text-primary mb-3">
                What if you could do this instead?
              </h2>
              <p className="text-xl text-text-secondary leading-relaxed">
                Same scenarios. Different outcome.
              </p>
            </div>

            <div className="space-y-3 text-left">
              {/* Engineer solution */}
              <div className="bg-gradient-to-br from-blue-500/10 to-cyan-500/10 border border-blue-500/30 rounded-xl p-5 hover:border-blue-500/50 transition-all">
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-11 h-11 rounded-xl bg-blue-500/20 flex items-center justify-center">
                    <svg className="w-6 h-6 text-blue-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <h3 className="text-base font-bold text-text-primary">
                        Screenshot that error. Stay in your debugger.
                      </h3>
                      <span className="text-xs px-2 py-0.5 bg-red-500/20 text-red-400 rounded-md font-medium">Engineer</span>
                    </div>
                    <p className="text-sm text-text-secondary leading-relaxed">
                      <span className="font-semibold text-text-primary">2 seconds.</span> The error screenshot is captured. Afterthought reads it, creates a task with the error details. You never leave your terminal. Your mental model stays intact.
                    </p>
                  </div>
                </div>
              </div>

              {/* Founder solution */}
              <div className="bg-gradient-to-br from-purple-500/10 to-violet-500/10 border border-purple-500/30 rounded-xl p-5 hover:border-purple-500/50 transition-all">
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-11 h-11 rounded-xl bg-purple-500/20 flex items-center justify-center">
                    <svg className="w-6 h-6 text-purple-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <h3 className="text-base font-bold text-text-primary">
                        Screenshot the error. Keep pitching.
                      </h3>
                      <span className="text-xs px-2 py-0.5 bg-purple-500/20 text-purple-400 rounded-md font-medium">Founder</span>
                    </div>
                    <p className="text-sm text-text-secondary leading-relaxed">
                      Error pops up mid-demo? <span className="font-semibold text-text-primary">One keystroke.</span> Screenshot captured. The exact error message, full stack trace, everything. Keep your pitch momentum. After the call: task is waiting with full details.
                    </p>
                  </div>
                </div>
              </div>

              {/* PM solution */}
              <div className="bg-gradient-to-br from-cyan-500/10 to-sky-500/10 border border-cyan-500/30 rounded-xl p-5 hover:border-cyan-500/50 transition-all">
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-11 h-11 rounded-xl bg-cyan-500/20 flex items-center justify-center">
                    <svg className="w-6 h-6 text-cyan-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <h3 className="text-base font-bold text-text-primary">
                        Screenshot each screen. Stay engaged.
                      </h3>
                      <span className="text-xs px-2 py-0.5 bg-blue-500/20 text-blue-400 rounded-md font-medium">PM</span>
                    </div>
                    <p className="text-sm text-text-secondary leading-relaxed">
                      UX issue on screen 3? <span className="font-semibold text-text-primary">Screenshot.</span> Button placement wrong on screen 7? <span className="font-semibold text-text-primary">Screenshot.</span> All 4 issues captured with context. You nod, you listen, you engage. No frantic scribbling.
                    </p>
                  </div>
                </div>
              </div>

              {/* Support solution */}
              <div className="bg-gradient-to-br from-emerald-500/10 to-green-500/10 border border-emerald-500/30 rounded-xl p-5 hover:border-emerald-500/50 transition-all">
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-11 h-11 rounded-xl bg-emerald-500/20 flex items-center justify-center">
                    <svg className="w-6 h-6 text-emerald-400" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <h3 className="text-base font-bold text-text-primary">
                        Screenshot issues. Triage without fear.
                      </h3>
                      <span className="text-xs px-2 py-0.5 bg-green-500/20 text-green-400 rounded-md font-medium">Support</span>
                    </div>
                    <p className="text-sm text-text-secondary leading-relaxed">
                      15 issues? <span className="font-semibold text-text-primary">15 screenshots.</span> Each becomes a task with smart reminders. Nothing gets buried. You follow up before they follow up with you. <span className="font-semibold text-text-primary">You look reliable.</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* The promise */}
            <div className="mt-7 p-6 bg-gradient-to-br from-accent/5 to-blue-500/5 border-2 border-accent/20 rounded-2xl">
              <div className="text-center mb-4">
                <h3 className="text-xl font-bold text-text-primary mb-2">
                  The Afterthought Promise
                </h3>
              </div>
              <div className="grid md:grid-cols-3 gap-4 text-center">
                <div>
                  <div className="w-12 h-12 mx-auto rounded-xl bg-accent/15 flex items-center justify-center mb-2">
                    <svg className="w-6 h-6 text-accent" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                      <path d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </div>
                  <p className="text-sm font-bold text-text-primary mb-1">2 Second Capture</p>
                  <p className="text-xs text-text-tertiary">Screenshot and done</p>
                </div>
                <div>
                  <div className="w-12 h-12 mx-auto rounded-xl bg-accent/15 flex items-center justify-center mb-2">
                    <svg className="w-6 h-6 text-accent" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                  </div>
                  <p className="text-sm font-bold text-text-primary mb-1">Zero Context Switch</p>
                  <p className="text-xs text-text-tertiary">Stay in flow, always</p>
                </div>
                <div>
                  <div className="w-12 h-12 mx-auto rounded-xl bg-accent/15 flex items-center justify-center mb-2">
                    <svg className="w-6 h-6 text-accent" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0121 12c0 5.523-4.477 10-10 10S1 17.523 1 12 5.477 2 11 2c.815 0 1.613.098 2.382.284" />
                    </svg>
                  </div>
                  <p className="text-sm font-bold text-text-primary mb-1">Nothing Forgotten</p>
                  <p className="text-xs text-text-tertiary">AI handles tracking</p>
                </div>
              </div>
              <div className="mt-5 pt-4 border-t border-accent/20">
                <p className="text-sm text-text-secondary text-center">
                  <span className="font-bold text-text-primary">You keep your 23 minutes.</span> Every. Single. Time.
                </p>
              </div>
            </div>
          </div>
        );

      case 2:
        // How It Works - With instant popup feature
        return (
          <div className="max-w-2xl mx-auto">
            <div className="text-center mb-8">
              <h2 className="text-3xl font-bold text-text-primary mb-3">
                Here's what actually happens
              </h2>
              <p className="text-xl text-text-secondary">
                From screenshot to organized task in seconds
              </p>
            </div>

            <div className="space-y-4">
              {/* Step 1: Screenshot + Instant Popup */}
              <div className="bg-gradient-to-br from-blue-500/10 to-cyan-500/10 border border-blue-500/20 rounded-xl p-6 hover:border-blue-500/40 transition-all">
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-blue-500/20 flex items-center justify-center">
                    <div className="text-2xl font-bold text-blue-500">1</div>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-bold text-text-primary mb-3">
                      Screenshot → Instant Popup
                    </h3>
                    <p className="text-sm text-text-secondary mb-4">
                      Take your screenshot. <span className="font-semibold text-text-primary">Afterthought pops up immediately.</span> You have two choices:
                    </p>

                    {/* Choice cards */}
                    <div className="space-y-3">
                      <div className="bg-bg-elevated border border-border-subtle rounded-lg p-4">
                        <div className="flex items-start gap-3">
                          <svg className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                            <path d="M13 7l5 5m0 0l-5 5m5-5H6" />
                          </svg>
                          <div>
                            <p className="text-sm font-semibold text-text-primary mb-1">Press Enter → Instant Save</p>
                            <p className="text-xs text-text-secondary">Screenshot saved to Vault. AI starts processing. You're back to work in 1 second.</p>
                          </div>
                        </div>
                      </div>

                      <div className="bg-bg-elevated border border-border-subtle rounded-lg p-4">
                        <div className="flex items-start gap-3">
                          <svg className="w-5 h-5 text-purple-500 flex-shrink-0 mt-0.5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                            <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                          <div>
                            <p className="text-sm font-semibold text-text-primary mb-2">Add Context → Superpower Mode</p>
                            <p className="text-xs text-text-secondary mb-3">Type notes. AI uses them to create smarter tasks.</p>

                            <div className="space-y-2 mt-3 pt-3 border-t border-border-subtle">
                              <div className="flex items-center gap-2 text-xs">
                                <kbd className="px-2 py-1 bg-bg-tertiary border border-border-subtle rounded text-text-tertiary">Type:</kbd>
                                <code className="text-accent">"remind in 2 hours"</code>
                              </div>
                              <p className="text-xs text-text-tertiary ml-16">→ AI sets reminder for 2 hours from now</p>
                            </div>

                            <div className="space-y-2 mt-2">
                              <div className="flex items-center gap-2 text-xs">
                                <kbd className="px-2 py-1 bg-bg-tertiary border border-border-subtle rounded text-text-tertiary">Type:</kbd>
                                <code className="text-accent">"https://github.com/..."</code>
                              </div>
                              <p className="text-xs text-text-tertiary ml-16">→ Link saved with task, one click to open</p>
                            </div>

                            <div className="space-y-2 mt-2">
                              <div className="flex items-center gap-2 text-xs">
                                <kbd className="px-2 py-1 bg-bg-tertiary border border-border-subtle rounded text-text-tertiary">Type:</kbd>
                                <code className="text-accent">"urgent, needs design review"</code>
                              </div>
                              <p className="text-xs text-text-tertiary ml-16">→ AI understands priority and context</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 2: AI Processing */}
              <div className="bg-gradient-to-br from-purple-500/10 to-pink-500/10 border border-purple-500/20 rounded-xl p-6 hover:border-purple-500/40 transition-all">
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-purple-500/20 flex items-center justify-center">
                    <div className="text-2xl font-bold text-purple-500">2</div>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-bold text-text-primary mb-2">
                      AI Does the Heavy Lifting
                    </h3>
                    <p className="text-sm text-text-secondary mb-3">
                      <span className="font-semibold text-text-primary">While you keep working,</span> GPT-4 Vision reads every pixel:
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex items-center gap-2 p-2 bg-bg-elevated rounded-lg border border-border-subtle">
                        <svg className="w-4 h-4 text-purple-500 flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                          <path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                        <span className="text-xs text-text-secondary">Extracts all text</span>
                      </div>
                      <div className="flex items-center gap-2 p-2 bg-bg-elevated rounded-lg border border-border-subtle">
                        <svg className="w-4 h-4 text-purple-500 flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                          <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                        </svg>
                        <span className="text-xs text-text-secondary">Finds action items</span>
                      </div>
                      <div className="flex items-center gap-2 p-2 bg-bg-elevated rounded-lg border border-border-subtle">
                        <svg className="w-4 h-4 text-purple-500 flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                          <path d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                        </svg>
                        <span className="text-xs text-text-secondary">Suggests category</span>
                      </div>
                      <div className="flex items-center gap-2 p-2 bg-bg-elevated rounded-lg border border-border-subtle">
                        <svg className="w-4 h-4 text-purple-500 flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                          <path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span className="text-xs text-text-secondary">Sets smart reminders</span>
                      </div>
                    </div>
                    <p className="text-xs text-text-tertiary mt-3 text-center">
                      <span className="font-semibold">⚡ Takes 5-10 seconds.</span> Costs $0.01-0.03 per screenshot.
                    </p>
                  </div>
                </div>
              </div>

              {/* Step 3: Organized & Searchable */}
              <div className="bg-gradient-to-br from-emerald-500/10 to-green-500/10 border border-emerald-500/20 rounded-xl p-6 hover:border-emerald-500/40 transition-all">
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-emerald-500/20 flex items-center justify-center">
                    <div className="text-2xl font-bold text-emerald-500">3</div>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-bold text-text-primary mb-2">
                      Everything Organized, Forever Searchable
                    </h3>
                    <p className="text-sm text-text-secondary mb-3">
                      Tasks appear in your dashboard. Notifications sent. <span className="font-semibold text-text-primary">You never have to remember.</span>
                    </p>
                    <div className="bg-bg-elevated border border-border-subtle rounded-lg p-4">
                      <div className="flex items-start gap-2 mb-2">
                        <svg className="w-5 h-5 text-emerald-500 flex-shrink-0 mt-0.5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                          <path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                        </svg>
                        <p className="text-xs text-text-secondary">Get notified when tasks are due or reminders fire</p>
                      </div>
                      <div className="flex items-start gap-2 mb-2">
                        <svg className="w-5 h-5 text-emerald-500 flex-shrink-0 mt-0.5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                          <path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                        <p className="text-xs text-text-secondary">Search by anything: customer name, feature, date, or topic</p>
                      </div>
                      <div className="flex items-start gap-2">
                        <svg className="w-5 h-5 text-emerald-500 flex-shrink-0 mt-0.5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                          <path d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                        </svg>
                        <p className="text-xs text-text-secondary">Everything stays on your device, forever</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 p-5 bg-gradient-to-br from-accent/5 to-accent/10 border border-accent/20 rounded-xl text-center">
              <p className="text-sm font-semibold text-text-primary mb-1">
                The Result?
              </p>
              <p className="text-base text-text-primary">
                <span className="font-bold">Zero context switch.</span> Zero things forgotten. <span className="font-bold">Maximum flow state.</span>
              </p>
            </div>
          </div>
        );

      case 3:
        // Vault & Search - The Power Feature
        return (
          <div className="max-w-2xl mx-auto">
            <div className="text-center mb-8">
              <h2 className="text-3xl font-bold text-text-primary mb-3">
                The Superpower: Semantic Search
              </h2>
              <p className="text-xl text-text-secondary">
                Everything you capture is instantly searchable. Forever.
              </p>
            </div>

            {/* Real-world scenario */}
            <div className="bg-gradient-to-br from-purple-500/10 to-indigo-500/10 border border-purple-500/20 rounded-2xl p-8 mb-6">
              <h3 className="text-xl font-bold text-text-primary mb-4 text-center">
                Real Example: Product Feedback
              </h3>

              <div className="space-y-5">
                {/* Step 1: Create category */}
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-purple-500 flex items-center justify-center text-white font-bold shadow-lg">
                    1
                  </div>
                  <div className="flex-1">
                    <h4 className="font-semibold text-text-primary mb-2">Create a Custom Category</h4>
                    <div className="bg-bg-elevated border border-border-subtle rounded-lg p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-sm font-medium text-text-primary">Category:</span>
                        <span className="px-3 py-1 bg-purple-500/20 text-purple-600 rounded-md border border-purple-500/30 text-sm font-medium">Product Feedback</span>
                      </div>
                      <p className="text-sm text-text-secondary italic">
                        "Screenshots containing customer feedback, feature requests, or user comments about our product"
                      </p>
                    </div>
                  </div>
                </div>

                {/* Step 2: Capture feedback */}
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-blue-500 flex items-center justify-center text-white font-bold shadow-lg">
                    2
                  </div>
                  <div className="flex-1">
                    <h4 className="font-semibold text-text-primary mb-2">Screenshot Customer Feedback</h4>
                    <div className="bg-bg-elevated border border-border-subtle rounded-lg p-4 space-y-2">
                      <div className="flex items-center gap-2">
                        <svg className="w-4 h-4 text-blue-500 flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                          <path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                        </svg>
                        <p className="text-sm text-text-secondary">Customer Sarah writes in Slack: "The newsfeed is great but could use better filtering!"</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <svg className="w-4 h-4 text-blue-500 flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                          <path d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                        </svg>
                        <p className="text-sm text-text-secondary">Customer John emails: "Love the dashboard! Newsfeed loads slowly though."</p>
                      </div>
                      <div className="mt-3 pt-3 border-t border-border-subtle">
                        <div className="flex items-center gap-2">
                          <svg className="w-5 h-5 text-green-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                            <path d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0121 12c0 5.523-4.477 10-10 10S1 17.523 1 12 5.477 2 11 2c.815 0 1.613.098 2.382.284" />
                          </svg>
                          <span className="text-sm font-medium text-green-600">Automatically saved to "Product Feedback"</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Step 3: Search later */}
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-emerald-500 flex items-center justify-center text-white font-bold shadow-lg">
                    3
                  </div>
                  <div className="flex-1">
                    <h4 className="font-semibold text-text-primary mb-2">Search When You Need It</h4>
                    <div className="bg-bg-elevated border border-border-subtle rounded-lg p-4 space-y-3">
                      <div className="flex items-center gap-2 p-3 bg-bg-tertiary rounded-lg border border-accent/30">
                        <svg className="w-5 h-5 text-accent flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                          <path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                        <input
                          type="text"
                          value="give me feedback received for newsfeed"
                          disabled
                          className="flex-1 bg-transparent text-sm text-text-primary outline-none"
                        />
                        <kbd className="px-2 py-1 text-xs bg-bg-elevated border border-border-subtle rounded">Ctrl+K</kbd>
                      </div>
                      <div className="text-xs text-success flex items-center gap-2">
                        <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                          <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span>Found 2 screenshots mentioning "newsfeed"</span>
                      </div>

                      <div className="mt-3 pt-3 border-t border-border-subtle">
                        <p className="text-xs text-text-tertiary mb-2">Or search by customer:</p>
                        <div className="flex items-center gap-2 p-2 bg-bg-tertiary rounded-lg border border-border-subtle">
                          <svg className="w-4 h-4 text-accent flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                            <path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                          </svg>
                          <span className="text-xs text-text-primary">feedback from Sarah</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Key insight */}
            <div className="bg-bg-tertiary border-l-4 border-accent rounded-lg p-6 mb-6">
              <div className="flex items-start gap-4">
                <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-accent/10 flex items-center justify-center">
                  <svg className="w-6 h-6 text-accent" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                    <path d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <div className="flex-1">
                  <h4 className="font-bold text-text-primary mb-2 text-lg">The Power of Semantic Search</h4>
                  <p className="text-text-secondary mb-3">
                    <span className="font-semibold text-text-primary">Anything in your screenshot is searchable.</span> Not just exact text matches - Afterthought understands context and meaning.
                  </p>
                  <ul className="space-y-2 text-sm text-text-secondary">
                    <li className="flex items-start gap-2">
                      <svg className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                        <path d="M5 13l4 4L19 7" />
                      </svg>
                      <span>Search by customer name, feature, date, or topic</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <svg className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                        <path d="M5 13l4 4L19 7" />
                      </svg>
                      <span>Ask natural questions like "what did Sarah say about performance?"</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <svg className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                        <path d="M5 13l4 4L19 7" />
                      </svg>
                      <span>Filter by custom categories to focus on specific types of information</span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            {/* More use cases */}
            <div>
              <h4 className="text-sm font-semibold text-text-tertiary uppercase tracking-wide mb-3">More Custom Category Ideas:</h4>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 rounded-full bg-blue-500"></div>
                    <span className="text-sm font-medium text-text-primary">Bug Reports</span>
                  </div>
                  <p className="text-xs text-text-tertiary">Customer issues & error screenshots</p>
                </div>
                <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 rounded-full bg-green-500"></div>
                    <span className="text-sm font-medium text-text-primary">Design Ideas</span>
                  </div>
                  <p className="text-xs text-text-tertiary">UI inspiration & mockups</p>
                </div>
                <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 rounded-full bg-purple-500"></div>
                    <span className="text-sm font-medium text-text-primary">Meeting Notes</span>
                  </div>
                  <p className="text-xs text-text-tertiary">Decisions & action items</p>
                </div>
                <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 rounded-full bg-orange-500"></div>
                    <span className="text-sm font-medium text-text-primary">Receipts</span>
                  </div>
                  <p className="text-xs text-text-tertiary">Expenses & invoices</p>
                </div>
              </div>
            </div>
          </div>
        );

      case 4:
        // API Key Setup (Required)
        return (
          <div className="max-w-lg mx-auto">
            <div className="text-center mb-8">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center mb-4 shadow-lg">
                <svg className="w-8 h-8 text-white" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                  <path d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                </svg>
              </div>
              <h2 className="text-3xl font-bold text-text-primary mb-3">
                One more thing: Your API Key
              </h2>
              <p className="text-lg text-text-secondary mb-2">
                We need GPT-4 Vision to read your screenshots.
              </p>
              <p className="text-sm text-text-tertiary">
                (Takes 2 minutes. Costs pennies per screenshot. Worth every cent.)
              </p>
            </div>

            <div className="space-y-4">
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
                    API key validated and saved successfully!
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
                    Testing with OpenAI...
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

              <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-5 space-y-4">
                <div>
                  <h4 className="text-sm font-bold text-text-primary mb-3">Don't have an API key? Get one in 2 minutes:</h4>
                  <ol className="text-sm text-text-secondary space-y-2">
                    <li className="flex items-start gap-2">
                      <span className="font-bold text-accent flex-shrink-0">1.</span>
                      <span>Visit <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline font-medium">platform.openai.com/api-keys</a></span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="font-bold text-accent flex-shrink-0">2.</span>
                      <span>Sign up or log in (it's free to create an account)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="font-bold text-accent flex-shrink-0">3.</span>
                      <span>Click <span className="font-medium">"Create new secret key"</span></span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="font-bold text-accent flex-shrink-0">4.</span>
                      <span>Copy and paste it above</span>
                    </li>
                  </ol>
                </div>

                <div className="pt-4 border-t border-border-subtle">
                  <h4 className="text-sm font-bold text-text-primary mb-2">Why this is worth it:</h4>
                  <div className="space-y-2 text-sm text-text-secondary">
                    <div className="flex items-center gap-2">
                      <svg className="w-4 h-4 text-emerald-500 flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                        <path d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span><span className="font-semibold text-text-primary">$0.01-0.03 per screenshot</span> (not per month)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <svg className="w-4 h-4 text-emerald-500 flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                        <path d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                      <span>Processing takes 5-10 seconds</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <svg className="w-4 h-4 text-emerald-500 flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                        <path d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                      </svg>
                      <span>You control your own key and data</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );

      case 5:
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

      case 6:
        // Ready for Your First Win
        return (
          <div className="text-center max-w-2xl mx-auto">
            <div className="mb-8">
              <div className="w-20 h-20 mx-auto rounded-full bg-gradient-to-br from-green-400 to-green-600 flex items-center justify-center mb-4 shadow-lg">
                <svg className="w-10 h-10 text-white" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                  <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h2 className="text-3xl font-bold text-text-primary mb-2">
                You're ready to start
              </h2>
              <p className="text-base text-text-secondary">
                Take your first screenshot and see it in action
              </p>
            </div>

            <div className="space-y-4 text-left">
              {/* Recommended shortcut */}
              <div className="bg-gradient-to-br from-green-500/10 to-emerald-500/10 border border-green-500/30 rounded-xl p-5">
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-green-500/20 flex items-center justify-center">
                    <svg className="w-5 h-5 text-green-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-base font-bold text-text-primary mb-2">Recommended: Use Screenshot Tool</h3>
                    <div className="bg-bg-elevated border border-border-subtle rounded-lg p-3 mb-3">
                      <kbd className="text-2xl font-mono text-green-500 font-bold">{getScreenshotShortcut()}</kbd>
                    </div>
                    <p className="text-sm text-text-secondary mb-2">
                      This lets you select a specific area of your screen for better, more focused screenshots.
                    </p>
                    <div className="text-xs text-text-tertiary bg-bg-tertiary px-3 py-2 rounded">
                      Saves to: <code className="font-mono">{getDefaultScreenshotPath()}</code>
                    </div>
                  </div>
                </div>
              </div>

              {/* What to capture */}
              <div className="bg-bg-tertiary border border-border-subtle rounded-xl p-4">
                <h4 className="text-sm font-semibold text-text-primary mb-3">What to capture:</h4>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center gap-2 p-2 bg-bg-elevated rounded">
                    <span className="text-text-secondary">Slack/Teams messages</span>
                  </div>
                  <div className="flex items-center gap-2 p-2 bg-bg-elevated rounded">
                    <span className="text-text-secondary">Email action items</span>
                  </div>
                  <div className="flex items-center gap-2 p-2 bg-bg-elevated rounded">
                    <span className="text-text-secondary">Bug reports</span>
                  </div>
                  <div className="flex items-center gap-2 p-2 bg-bg-elevated rounded">
                    <span className="text-text-secondary">Meeting notes</span>
                  </div>
                </div>
              </div>

              {/* What happens */}
              <div className="bg-bg-tertiary border border-border-subtle rounded-xl p-4">
                <h4 className="text-sm font-semibold text-text-primary mb-3">What happens next:</h4>
                <div className="space-y-2">
                  <div className="flex items-center gap-3 text-xs">
                    <div className="w-5 h-5 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0">
                      <span className="text-xs font-bold text-accent">1</span>
                    </div>
                    <span className="text-text-secondary">Popup appears → Press Enter or add notes</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <div className="w-5 h-5 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0">
                      <span className="text-xs font-bold text-accent">2</span>
                    </div>
                    <span className="text-text-secondary">AI processes in 5-10 seconds</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <div className="w-5 h-5 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0">
                      <span className="text-xs font-bold text-accent">3</span>
                    </div>
                    <span className="text-text-secondary">Tasks created with reminders</span>
                  </div>
                </div>
              </div>

              <div className="text-center pt-2">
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
        <div className="flex-1 overflow-y-auto px-6 py-8">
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
