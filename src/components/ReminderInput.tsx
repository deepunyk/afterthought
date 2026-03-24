import { useState, useEffect } from "react";
import DateTimePicker from "./DateTimePicker";
import { parseAppDate } from "../utils/dateUtils";

interface ReminderInputProps {
  value: string | null;
  onChange: (value: string | null) => void;
}

export default function ReminderInput({ value, onChange }: ReminderInputProps) {
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  // Parse existing value when component mounts or value changes
  useEffect(() => {
    if (value) {
      setSelectedDate(parseAppDate(value));
    } else {
      setSelectedDate(null);
    }
  }, [value]);

  const handleDateChange = (date: Date | null) => {
    setSelectedDate(date);
    onChange(date ? date.toISOString() : null);
  };

  return (
    <DateTimePicker
      selected={selectedDate}
      onChange={handleDateChange}
      placeholderText="Select reminder date and time"
      minDate={new Date()}
    />
  );
}
