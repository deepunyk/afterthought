type ModelOption = {
  value: string;
  label: string;
  helper: string;
  badge?: string;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
};

export const DEFAULT_MODEL = "gpt-6-luna";

export const MODEL_OPTIONS: ModelOption[] = [
  {
    value: "gpt-6-luna",
    label: "GPT-6 Luna",
    helper: "Fast, efficient image understanding for everyday screenshots.",
    badge: "Recommended",
    inputPricePerMillion: 0.1,
    outputPricePerMillion: 0.5,
  },
  {
    value: "gpt-6-sol",
    label: "GPT-6 Sol",
    helper: "More capable reasoning for dense or ambiguous screenshots.",
    inputPricePerMillion: 2,
    outputPricePerMillion: 10,
  },
  {
    value: "gpt-6-astra",
    label: "GPT-6 Astra",
    helper: "Most capable model for difficult screenshots; costs more.",
    inputPricePerMillion: 10,
    outputPricePerMillion: 50,
  },
  {
    value: "gpt-5.6-luna",
    label: "GPT-5.6 Luna",
    helper: "Previous generation efficient model.",
    badge: "Legacy",
    inputPricePerMillion: 0.2,
    outputPricePerMillion: 1.2,
  },
  {
    value: "gpt-5.4-nano",
    label: "GPT-5.4 Nano",
    helper: "Previous generation model for fast, high-volume processing.",
    badge: "Legacy",
    inputPricePerMillion: 0.2,
    outputPricePerMillion: 1.25,
  },
  {
    value: "gpt-5.4-mini",
    label: "GPT-5.4 Mini",
    helper: "Previous generation option for stronger reasoning.",
    badge: "Legacy",
    inputPricePerMillion: 0.75,
    outputPricePerMillion: 4.5,
  },
  {
    value: "gpt-4o-mini",
    label: "GPT-4o Mini",
    helper: "Legacy model. Consider switching to GPT-6 Luna.",
    badge: "Legacy",
    inputPricePerMillion: 0.15,
    outputPricePerMillion: 0.6,
  },
  {
    value: "gpt-4.1-mini",
    label: "GPT-4.1 Mini",
    helper: "Legacy model. Consider switching to GPT-6 Luna.",
    badge: "Legacy",
    inputPricePerMillion: 0.4,
    outputPricePerMillion: 1.6,
  },
];
