import React from 'react';

interface VortexEmblemProps {
  variant?: 'shield' | 'full';
  className?: string;
  alt?: string;
}

export const VortexEmblem: React.FC<VortexEmblemProps> = ({
  variant = 'shield',
  className = 'w-8 h-8',
  alt = 'Logo oficial Vortex ID'
}) => {
  return (
    <div
      className={`relative overflow-hidden bg-[#030917] ring-1 ring-slate-300/70 dark:ring-cyan-400/20 shrink-0 select-none ${className}`}
    >
      <img
        src="/assets/vortex_icon_santa_header.png?v=1"
        alt={alt}
        className={
          variant === 'shield'
            ? 'w-full h-full object-contain scale-[1.08] pointer-events-none block'
            : 'w-full h-full object-contain scale-[1.04] pointer-events-none block'
        }
      />
    </div>
  );
};
