import { useState, useEffect } from "react";
import DateTimePicker from "./DateTimePicker";

interface ReminderInputProps {
  value: string | null;
  onChange: (value: string | null) => void;
}

export default function ReminderInput({ value, onChange }: ReminderInputProps) {
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  // Parse existing value when component mounts or value changes
  useEffect(() => {
    if (value) {
      setSelectedDate(new Date(value));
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
