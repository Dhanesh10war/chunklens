import React, { useState, useEffect } from 'react';
import { cn } from '../../utils/cn';

export interface SliderWithInputProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unitLabel?: string;
  onChange: (value: number) => void;
  className?: string;
}

export const SliderWithInput: React.FC<SliderWithInputProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unitLabel,
  onChange,
  className,
}) => {
  const sliderId = `slider-${label.toLowerCase().replace(/\s+/g, '-')}`;
  const inputId = `input-${label.toLowerCase().replace(/\s+/g, '-')}`;

  // Instantaneous local state for 120 FPS slider response
  const [displayValue, setDisplayValue] = useState<number>(value);

  useEffect(() => {
    setDisplayValue(value);
  }, [value]);

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVal = Number(e.target.value);
    setDisplayValue(nextVal);
    onChange(nextVal);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === '') return;
    const num = Number(raw);
    if (!isNaN(num)) {
      const clamped = Math.max(min, Math.min(max, num));
      setDisplayValue(clamped);
      onChange(clamped);
    }
  };

  // Apple-style track fill calculation
  const percentage = Math.max(0, Math.min(100, ((displayValue - min) / (max - min || 1)) * 100));

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {/* Header: Label + Synchronized Number Input */}
      <div className="flex items-center justify-between">
        <label htmlFor={sliderId} className="text-xs font-medium text-text-secondary select-none">
          {label}
        </label>
        <div className="flex items-center space-x-1.5">
          <input
            id={inputId}
            type="number"
            min={min}
            max={max}
            step={step}
            value={displayValue}
            onChange={handleInputChange}
            aria-label={`${label} numeric value`}
            className="h-6 w-16 text-right font-mono text-xs tabular-nums bg-surface-2 border border-border-default hover:border-border-hover focus:border-accent rounded-control px-1.5 text-text focus-ring transition-colors"
          />
          {unitLabel && (
            <span className="text-xs text-text-tertiary font-mono select-none">
              {unitLabel}
            </span>
          )}
        </div>
      </div>

      {/* Range Slider with Apple-Style Active Fill Track & 28px Touch Target */}
      <div className="relative flex items-center min-h-[28px] group">
        {/* Background Inactive Track */}
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 bg-surface-2 rounded-full overflow-hidden pointer-events-none">
          {/* Active Progress Fill Track */}
          <div
            className="h-full bg-accent rounded-full transition-all duration-75 ease-out"
            style={{ width: `${percentage}%` }}
          />
        </div>
        <input
          id={sliderId}
          type="range"
          min={min}
          max={max}
          step={step}
          value={displayValue}
          onChange={handleSliderChange}
          aria-label={label}
          className="relative w-full h-7 bg-transparent appearance-none cursor-pointer accent-accent focus-ring active:scale-[0.99] transition-transform duration-75"
        />
      </div>

      {/* Min / Max Range Indicators */}
      <div className="flex justify-between text-xs text-text-tertiary font-mono tabular-nums select-none -mt-1">
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  );
};
