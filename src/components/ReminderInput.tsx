import { useState, useEffect } from "react";
import DateTimePicker from "./DateTimePicker";

interface ReminderInputProps {
  value: string | null;
  onChange: (value: string | null) => void;
}

export default function ReminderInput({ value, onChange }: ReminderInputProps) {
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [isEditingExisting, setIsEditingExisting] = useState(false);

  // Parse existing value when component mounts or value changes
  useEffect(() => {
    if (value) {
      setSelectedDate(new Date(value));
    } else {
      setSelectedDate(null);
    }
  }, [value]);

  const getPresetOptions = () => {
    const now = new Date();
    const options = [
      {
        label: "In 1 hour",
        icon: "⏰",
        getValue: () => {
          const date = new Date(now.getTime() + 60 * 60 * 1000);
          return date.toISOString();
        }
      },
      {
        label: "In 4 hours",
        icon: "⏰",
        getValue: () => {
          const date = new Date(now.getTime() + 4 * 60 * 60 * 1000);
          return date.toISOString();
        }
      },
      {
        label: "Tomorrow 9am",
        icon: "🌅",
        getValue: () => {
          const date = new Date(now);
          date.setDate(date.getDate() + 1);
          date.setHours(9, 0, 0, 0);
          return date.toISOString();
        }
      },
      {
        label: "Next Monday 9am",
        icon: "📅",
        getValue: () => {
          const date = new Date(now);
          const daysUntilMonday = (8 - date.getDay()) % 7 || 7;
          date.setDate(date.getDate() + daysUntilMonday);
          date.setHours(9, 0, 0, 0);
          return date.toISOString();
        }
      },
    ];

    return options;
  };

  const handlePresetClick = (getValue: () => string) => {
    onChange(getValue());
    setShowCustomPicker(false);
  };

  const handleDateChange = (date: Date | null) => {
    if (date) {
      setSelectedDate(date);
      onChange(date.toISOString());
      setShowCustomPicker(false);
    }
  };

  const handleClear = () => {
    onChange(null);
    setSelectedDate(null);
    setShowCustomPicker(false);
  };

  const formatReminderDisplay = (isoString: string) => {
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = date.getTime() - now.getTime();
    const diffHours = Math.round(diffMs / (1000 * 60 * 60));
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

    // Format time
    const timeStr = date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });

    // Relative date
    if (diffHours < 24) {
      if (diffHours <= 0) {
        return `Past due (${timeStr})`;
      }
      return `In ${diffHours}h (${timeStr})`;
    } else if (diffDays === 1) {
      return `Tomorrow at ${timeStr}`;
    } else if (diffDays < 7) {
      const dayName = date.toLocaleDateString('en-US', { weekday: 'long' });
      return `${dayName} at ${timeStr}`;
    } else {
      const dateStr = date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
      });
      return `${dateStr} at ${timeStr}`;
    }
  };

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-text-secondary">
        Remind me
      </label>

      {/* Current Reminder Display - Clickable to edit */}
      {value && !showCustomPicker && (
        <div className="flex items-center gap-2">
          <div
            onClick={() => {
              setIsEditingExisting(true);
              setShowCustomPicker(true);
            }}
            className="flex-1 flex items-center gap-2 p-3 bg-accent/10 border border-accent/30 rounded-lg cursor-pointer hover:bg-accent/15 transition-all"
            title="Click to change reminder"
          >
            <span className="text-lg">🔔</span>
            <span className="flex-1 text-sm text-text-primary font-medium">
              {formatReminderDisplay(value)}
            </span>
            <span className="text-xs text-accent opacity-60">Edit</span>
          </div>
          <button
            type="button"
            onClick={handleClear}
            className="p-3 text-text-tertiary hover:text-error hover:bg-error/10 rounded-lg transition-all"
            title="Remove reminder"
          >
            <svg className="w-5 h-5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
              <path d="M6 18L18 6M6 6l12 12"></path>
            </svg>
          </button>
        </div>
      )}

      {/* Preset Options */}
      {!value && !showCustomPicker && (
        <div className="grid grid-cols-2 gap-2">
          {getPresetOptions().map((option, index) => (
            <button
              key={index}
              type="button"
              onClick={() => handlePresetClick(option.getValue)}
              className="flex items-center gap-2 p-3 text-left text-sm bg-bg-tertiary hover:bg-surface-hover border border-border rounded-lg transition-all"
            >
              <span className="text-lg">{option.icon}</span>
              <span className="text-text-primary">{option.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Custom Picker Button */}
      {!value && !showCustomPicker && (
        <button
          type="button"
          onClick={() => {
            setIsEditingExisting(false);
            setShowCustomPicker(true);
          }}
          className="w-full p-3 text-sm text-text-secondary hover:text-text-primary bg-bg-tertiary hover:bg-surface-hover border border-border rounded-lg transition-all text-left"
        >
          ⏱️ Custom date & time...
        </button>
      )}

      {/* Custom Date/Time Picker */}
      {showCustomPicker && (
        <div className="p-4 bg-bg-tertiary border border-border rounded-lg space-y-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-text-primary">
              {isEditingExisting ? "Change reminder" : "Pick date & time"}
            </span>
            <button
              type="button"
              onClick={() => {
                setShowCustomPicker(false);
              }}
              className="text-text-tertiary hover:text-text-primary text-sm"
            >
              Cancel
            </button>
          </div>

          {/* Quick presets only when editing existing reminder */}
          {isEditingExisting && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {getPresetOptions().map((option, index) => (
                  <button
                    key={index}
                    type="button"
                    onClick={() => handlePresetClick(option.getValue)}
                    className="flex items-center gap-2 p-2 text-left text-xs bg-bg-primary hover:bg-surface-hover border border-border rounded transition-all"
                  >
                    <span>{option.icon}</span>
                    <span className="text-text-primary">{option.label}</span>
                  </button>
                ))}
              </div>

              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-border-subtle"></div>
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-bg-tertiary px-2 text-text-tertiary">or pick custom time</span>
                </div>
              </div>
            </>
          )}

          <DateTimePicker
            selected={selectedDate}
            onChange={handleDateChange}
            placeholderText="Select date and time"
            minDate={new Date()}
            className="text-sm"
          />

          {value && (
            <button
              type="button"
              onClick={handleClear}
              className="w-full p-2 text-xs text-error hover:text-error/80 transition-colors"
            >
              Remove reminder
            </button>
          )}
        </div>
      )}
    </div>
  );
}
