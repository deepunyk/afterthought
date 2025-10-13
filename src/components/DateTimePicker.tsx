import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";

interface DateTimePickerProps {
  selected: Date | null;
  onChange: (date: Date | null) => void;
  onCalendarClose?: () => void;
  placeholderText?: string;
  showTimeSelect?: boolean;
  timeIntervals?: number;
  dateFormat?: string;
  minDate?: Date;
  disabled?: boolean;
  className?: string;
  open?: boolean;
}

export default function DateTimePicker({
  selected,
  onChange,
  onCalendarClose,
  placeholderText = "Select date and time",
  showTimeSelect = true,
  timeIntervals = 15,
  dateFormat = "MMM d, yyyy h:mm aa",
  minDate,
  disabled = false,
  className = "",
  open,
}: DateTimePickerProps) {
  return (
    <DatePicker
      selected={selected}
      onChange={onChange}
      onCalendarClose={onCalendarClose}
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
      open={open}
      onClickOutside={onCalendarClose}
    />
  );
}
