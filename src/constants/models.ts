export type ModelOption = {
  value: string;
  label: string;
  helper: string;
  badge?: string;
  screenshotsPerDollar: {
    min: number;
    max: number;
  };
  onboardingReason: string;
};

export const MODEL_OPTIONS: ModelOption[] = [
  {
    value: "gpt-5.4-nano",
    label: "GPT-5.4 Nano",
    helper: "Best default for fast, high-volume screenshot processing.",
    badge: "Recommended",
    screenshotsPerDollar: { min: 1000, max: 2000 },
    onboardingReason: "Fast, low-cost image understanding for most screenshots.",
  },
  {
    value: "gpt-5.4-mini",
    label: "GPT-5.4 Mini",
    helper: "Better when screenshots are noisy or need stronger reasoning.",
    screenshotsPerDollar: { min: 250, max: 500 },
    onboardingReason: "Stronger reasoning when screenshots are dense, messy, or ambiguous.",
  },
  {
    value: "gpt-4o-mini",
    label: "GPT-4o Mini",
    helper: "Low-cost fallback if you prefer to stay on the 4o family.",
    screenshotsPerDollar: { min: 1000, max: 2500 },
    onboardingReason: "Older low-cost fallback if you want to stay on the 4o family.",
  },
  {
    value: "gpt-4.1-mini",
    label: "GPT-4.1 Mini",
    helper: "Older mini option with solid multimodal performance.",
    screenshotsPerDollar: { min: 500, max: 1000 },
    onboardingReason: "Older multimodal fallback with balanced cost and quality.",
  },
];

export const MODEL_DESCRIPTIONS: Record<string, string> = Object.fromEntries(
  MODEL_OPTIONS.map((option) => {
    const screenshotsText =
      option.screenshotsPerDollar.min === option.screenshotsPerDollar.max
        ? `${option.screenshotsPerDollar.min.toLocaleString()}`
        : `${option.screenshotsPerDollar.min.toLocaleString()} to ${option.screenshotsPerDollar.max.toLocaleString()}`;

    return [
      option.value,
      `${option.onboardingReason} About $1 covers roughly ${screenshotsText} typical screenshots.`,
    ];
  }),
);

function formatUsd(value: number): string {
  return `$${value.toFixed(value < 0.01 ? 4 : 2)}`;
}

export function getApproxCostPerScreenshot(model: string): string {
  const option = MODEL_OPTIONS.find((entry) => entry.value === model);
  if (!option) {
    return "Varies by model.";
  }

  const lowCost = 1 / option.screenshotsPerDollar.max;
  const highCost = 1 / option.screenshotsPerDollar.min;

  if (Math.abs(lowCost - highCost) < 0.0001) {
    return `${formatUsd(lowCost)} per screenshot`;
  }

  return `${formatUsd(lowCost)} to ${formatUsd(highCost)} per screenshot`;
}

export function getApproxSpendSummary(model: string): string {
  const option = MODEL_OPTIONS.find((entry) => entry.value === model);
  if (!option) {
    return "Pricing varies by model.";
  }

  const min = option.screenshotsPerDollar.min.toLocaleString();
  const max = option.screenshotsPerDollar.max.toLocaleString();

  return `$1 per ${min} to ${max} screenshots`;
}
