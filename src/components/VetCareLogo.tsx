import React from 'react';

interface VetCareLogoProps {
  variant?: 'default' | 'on-dark';
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
  className?: string;
}

export const VetCareLogo: React.FC<VetCareLogoProps> = ({
  variant = 'default',
  size = 'md',
  showSubtitle = true,
  className = '',
}) => {
  const isOnDark = variant === 'on-dark';

  const dimensions = {
    sm: { icon: 'w-9 h-9', word: 'text-xl', sub: 'text-[9px]' },
    md: { icon: 'w-12 h-12', word: 'text-2xl', sub: 'text-[10px]' },
    lg: { icon: 'w-16 h-16', word: 'text-3xl', sub: 'text-[11px]' },
  }[size];

  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <div
        className={`flex items-center justify-center rounded-xl shrink-0 ${
          isOnDark ? 'bg-white/95 p-1.5 shadow-sm' : ''
        }`}
      >
        <svg
          viewBox="0 0 80 76"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={dimensions.icon}
          aria-hidden="true"
        >
          {/* Dog silhouette left */}
          <path
            d="M14 64C14 55 18 46 21 38C19 35 16 32 16 26C16 17 22 10 30 10C35 10 38 13 40 16C41 18 40 21 37 22C35 23 32 23 31 25C30 27 32 31 35 34C38 37 42 40 42 46"
            stroke="#11559E"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M20 14C17 17 17 24 20 27"
            stroke="#11559E"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <circle cx="28" cy="17.5" r="1.6" fill="#11559E" />
          {/* Cat silhouette right */}
          <path
            d="M65 64C65 55 61 48 59 41C62 37 63 32 61 25L63 16L55 21C52 19 48 19 45 22C42 25 41 31 44 36C46 39 43 42 41 46"
            stroke="#4EA071"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="53" cy="27" r="1.5" fill="#4EA071" />
          {/* Heart + medical cross center */}
          <path
            d="M40 66C40 66 25 56 25 46.5C25 41.8 28.6 38.5 32.8 38.5C35.8 38.5 38.4 40.3 40 42.8C41.6 40.3 44.2 38.5 47.2 38.5C51.4 38.5 55 41.8 55 46.5C55 56 40 66 40 66Z"
            fill="#4EA071"
            fillOpacity="0.16"
            stroke="#4EA071"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path
            d="M40 46V56M35 51H45"
            stroke="#2E734B"
            strokeWidth="3"
            strokeLinecap="round"
          />
          {/* Base line */}
          <path
            d="M10 66H30M50 66H70"
            stroke="#11559E"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <div className="flex flex-col leading-none">
        <div className={`font-display font-extrabold tracking-tight ${dimensions.word}`}>
          <span className={isOnDark ? 'text-white' : 'text-[#11559E]'}>Vet</span>
          <span className={isOnDark ? 'text-[#A8E2BF]' : 'text-[#58A477]'}>Care</span>
        </div>
        {showSubtitle && (
          <div className="flex items-center gap-1.5 mt-1">
            <span
              className={`h-px w-3 ${isOnDark ? 'bg-white/40' : 'bg-[#2E734B]/40'}`}
              aria-hidden="true"
            />
            <span
              className={`font-display font-semibold tracking-[0.14em] uppercase whitespace-nowrap ${dimensions.sub} ${
                isOnDark ? 'text-white/90' : 'text-[#2E734B]'
              }`}
            >
              Clínica Veterinária
            </span>
            <span
              className={`h-px w-3 ${isOnDark ? 'bg-white/40' : 'bg-[#2E734B]/40'}`}
              aria-hidden="true"
            />
          </div>
        )}
      </div>
    </div>
  );
};
