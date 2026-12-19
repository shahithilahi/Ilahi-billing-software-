import React from 'react';

interface IlahiLogoProps {
  compact?: boolean;
  subtitle?: string;
}

export const IlahiLogo: React.FC<IlahiLogoProps> = ({ compact = false, subtitle }) => {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-black text-white dark:bg-white dark:text-black">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="block"
        >
          <path d="M5 4H10V20H5V4Z" fill="currentColor" />
          <path d="M13 4H19V8H13V4Z" fill="currentColor" opacity="0.85" />
          <path d="M13 11H19V14H13V11Z" fill="currentColor" opacity="0.65" />
          <path d="M13 17H19V20H13V17Z" fill="currentColor" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-none">
          <div className="text-[15px] font-bold tracking-tight text-black dark:text-white whitespace-nowrap">
            ILAHI
          </div>
          {subtitle ? (
            <div className="mt-0.5 text-[11px] font-medium text-[#777777] dark:text-neutral-400 whitespace-nowrap">
              {subtitle}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
