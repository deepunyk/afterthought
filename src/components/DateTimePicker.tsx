import React from "react";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";

interface DateTimePickerProps {
  selected: Date | null;
  onChange: (date: Date | null) => void;
  placeholderText?: string;
  showTimeSelect?: boolean;
  timeIntervals?: number;
  dateFormat?: string;
  minDate?: Date;
  disabled?: boolean;
  className?: string;
}

export default function DateTimePicker({
  selected,
  onChange,
  placeholderText = "Select date and time",
  showTimeSelect = true,
  timeIntervals = 15,
  dateFormat = "MMM d, yyyy h:mm aa",
  minDate,
  disabled = false,
  className = "",
}: DateTimePickerProps) {
  return (
    <DatePicker
      selected={selected}
      onChange={onChange}
      showTimeSelect={showTimeSelect}
      timeIntervals={timeIntervals}
      dateFormat={dateFormat}
      placeholderText={placeholderText}
      minDate={minDate}
      disabled={disabled}
      className={`input ${className}`}
      calendarClassName="custom-datepicker"
      wrapperClassName="w-full"
      popperClassName="custom-datepicker-popper"
      showPopperArrow={false}
      shouldCloseOnSelect={false}
    />
  );
}
