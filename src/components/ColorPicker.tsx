import { useState, useEffect } from "react";
import { CATEGORY_COLOR_PALETTE } from "../constants";

interface ColorPickerProps {
  value: string;
  onChange: (color: string) => void;
  label?: string;
}

export default function ColorPicker({ value, onChange, label }: ColorPickerProps) {
  const [isOpen, setIsOpen] = useState(false);

  const selectedColor = CATEGORY_COLOR_PALETTE.find((color) => color.value === value) || CATEGORY_COLOR_PALETTE[0];

  // Handle ESC key to close color picker dropdown
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation(); // Prevent ESC from propagating to parent components
        setIsOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  return (
    <div className="relative">
      {label && (
        <label className="block text-sm font-medium text-text-primary mb-2">
          {label}
        </label>
      )}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-2 bg-bg-secondary border border-border-subtle rounded-lg hover:border-accent transition-colors"
      >
        <div
          className="w-5 h-5 rounded border border-border-subtle"
          style={{ backgroundColor: selectedColor.value }}
        />
        <span className="text-sm text-text-primary">{selectedColor.name}</span>
        <svg
          className={`w-4 h-4 text-text-tertiary transition-transform ${isOpen ? "rotate-180" : ""}`}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path d="M19 9l-7 7-7-7"></path>
        </svg>
      </button>
      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={() => setIsOpen(false)}
          />
          <div className="absolute z-20 mt-2 p-3 bg-bg-elevated border border-border-emphasis rounded-lg shadow-lg w-64">
            <div className="grid grid-cols-6 gap-2">
              {CATEGORY_COLOR_PALETTE.map((color) => (
                <button
                  key={color.value}
                  type="button"
                  onClick={() => {
                    onChange(color.value);
                    setIsOpen(false);
                  }}
                  className={`w-9 h-9 rounded-lg border-2 transition-all hover:scale-110 ${
                    value === color.value
                      ? "border-white ring-2 ring-accent"
                      : "border-transparent hover:border-border-subtle"
                  }`}
                  style={{ backgroundColor: color.value }}
                  title={color.name}
                />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
