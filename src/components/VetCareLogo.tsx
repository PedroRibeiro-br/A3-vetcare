import React from 'react';

interface VetCareLogoProps {
  variant?: 'default' | 'on-dark';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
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
    xs: {
      gap: 'gap-2',
      icon: 'w-7 h-7',
      word: 'text-[17px]',
      sub: 'text-[7.5px]',
      rule: 'w-2',
      subGap: 'gap-1 mt-0.5',
    },
    sm: {
      gap: 'gap-2.5',
      icon: 'w-10 h-10',
      word: 'text-2xl',
      sub: 'text-[8.5px]',
      rule: 'w-2.5',
      subGap: 'gap-1.5 mt-0.5',
    },
    md: {
      gap: 'gap-3',
      icon: 'w-11 h-12 md:w-12 md:h-14 xl:w-14 xl:h-[60px]',
      word: 'text-[26px] md:text-[30px] xl:text-[34px]',
      sub: 'text-[9px] xl:text-[10px]',
      rule: 'w-3.5',
      subGap: 'gap-1.5 mt-1',
    },
    lg: {
      gap: 'gap-3.5 sm:gap-4',
      icon: 'w-14 h-16 sm:w-16 sm:h-[70px] xl:w-[74px] xl:h-[80px]',
      word: 'text-[30px] sm:text-[36px] xl:text-[42px]',
      sub: 'text-[10px] sm:text-[11px]',
      rule: 'w-3.5 sm:w-4',
      subGap: 'gap-2 mt-1',
    },
    xl: {
      gap: 'gap-4',
      icon: 'w-16 h-[72px] sm:w-20 sm:h-[86px]',
      word: 'text-4xl sm:text-[46px]',
      sub: 'text-[11px] sm:text-xs',
      rule: 'w-4 sm:w-5',
      subGap: 'gap-2 mt-1.5',
    },
  }[size];

  const blueStroke = isOnDark ? '#0B4788' : '#0D4B8E';
  const greenStroke = isOnDark ? '#569D6E' : '#4E9464';

  return (
    <div className={`inline-flex items-center ${dimensions.gap} select-none bg-transparent ${className}`}>
      <svg
        viewBox="0 0 50 54"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${dimensions.icon} shrink-0`}
        aria-hidden="true"
      >
        {/* Dog Silhouette (exact original outline & proportions) */}
        <path
          d="M5.5 51.0 C5.0 47.0 7.8 45.2 9.5 44.5 C8.8 39.2 7.6 32.0 8.5 26.5 C9.4 21.5 11.4 17.5 11.8 14.5 C10.8 12.0 10.6 8.8 12.6 6.2 C14.6 3.7 18.0 3.2 21.5 4.2 C24.6 5.1 26.2 7.5 28.8 8.3 C30.6 8.9 31.2 10.8 29.8 12.6 C28.5 14.2 26.0 15.6 23.6 15.8 C25.2 18.8 27.6 22.8 28.4 27.2"
          stroke={blueStroke}
          strokeWidth="2.15"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Dog Floppy Ear */}
        <path
          d="M12.2 15.4 C15.4 16.0 17.0 14.2 16.9 11.6 C16.8 9.2 14.6 7.8 12.4 8.8"
          stroke={blueStroke}
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Dog Eye */}
        <circle cx="22.1" cy="8.5" r="1.15" fill={blueStroke} />
        {/* Dog Base + Left Heart Lobe */}
        <path
          d="M5.5 51.0 H25.6 C21.2 47.5 16.2 42.5 16.2 36.2 C16.2 31.8 19.3 29.3 22.7 29.3 C25.2 29.3 27.1 30.8 28.1 32.8"
          stroke={blueStroke}
          strokeWidth="2.15"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Cat Silhouette (exact original outline & proportions) */}
        <path
          d="M29.4 27.6 C30.8 23.8 33.4 19.5 34.8 16.8 L36.0 12.3 L38.5 15.6 L40.6 13.0 L41.2 17.4 C42.8 18.8 44.3 21.2 44.6 23.2 C44.9 24.8 43.8 26.0 42.1 26.5 C43.4 30.8 45.2 37.5 45.4 43.5 C45.5 46.8 46.8 48.2 47.0 51.0"
          stroke={greenStroke}
          strokeWidth="2.05"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Cat Eye */}
        <circle cx="40.3" cy="20.4" r="1.0" fill={greenStroke} />
        {/* Cat Base + Right Heart Lobe */}
        <path
          d="M47.0 51.0 H29.8 C34.5 47.5 39.2 42.5 39.2 36.2 C39.2 31.8 36.2 29.3 32.8 29.3 C30.4 29.3 28.7 30.8 28.1 32.8"
          stroke={greenStroke}
          strokeWidth="2.05"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Solid Medical Cross inside Transparent Heart */}
        <path
          d="M26.8 35.1 H30.4 V38.5 H33.8 V42.1 H30.4 V45.5 H26.8 V42.1 H23.4 V38.5 H26.8 Z"
          fill={greenStroke}
        />
      </svg>

      <div className="flex flex-col leading-none">
        <div className={`font-display font-bold tracking-tight ${dimensions.word}`}>
          <span style={{ color: blueStroke }}>Vet</span>
          <span style={{ color: greenStroke }}>Care</span>
        </div>
        {showSubtitle && (
          <div className={`flex items-center ${dimensions.subGap}`}>
            <span
              className={`h-px ${dimensions.rule} ${
                isOnDark ? 'bg-white/55' : 'bg-[#569669]/70'
              }`}
              aria-hidden="true"
            />
            <span
              className={`font-sans font-semibold tracking-[0.14em] uppercase whitespace-nowrap ${dimensions.sub} ${
                isOnDark ? 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]' : 'text-[#32383D]'
              }`}
            >
              Clínica Veterinária
            </span>
            <span
              className={`h-px ${dimensions.rule} ${
                isOnDark ? 'bg-white/55' : 'bg-[#569669]/70'
              }`}
              aria-hidden="true"
            />
          </div>
        )}
      </div>
    </div>
  );
};
