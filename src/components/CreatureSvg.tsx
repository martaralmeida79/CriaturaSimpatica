import React from 'react';
import type { CreatureProfile } from '../types.ts';

interface CreatureSvgProps {
  creature: CreatureProfile;
  className?: string;
}

export const CreatureSvg: React.FC<CreatureSvgProps> = ({ creature, className = 'w-44 h-44' }) => {
  const color = creature.cor || '#F0644B';
  const eyeCount = parseInt(creature.olhos, 10) || 2;
  const ink = '#1B2A4E';
  const eyeXs = eyeCount === 1 ? [100] : eyeCount === 2 ? [78, 122] : [62, 100, 138];

  return (
    <svg
      viewBox="0 0 200 200"
      role="img"
      aria-label={`Desenho da criatura ${creature.nome || 'sem nome'}`}
      className={className}
    >
      {creature.extra === 'orelhas' && (
        <g>
          <circle cx="54" cy="56" r="21" fill={color} />
          <circle cx="146" cy="56" r="21" fill={color} />
          <circle cx="54" cy="56" r="10" fill="#ffffff" opacity="0.55" />
          <circle cx="146" cy="56" r="10" fill="#ffffff" opacity="0.55" />
        </g>
      )}
      {creature.extra === 'antenas' && (
        <g>
          <path d="M82 56 L66 20 M118 56 L134 20" stroke={ink} strokeWidth="5" strokeLinecap="round" className="dark:stroke-slate-200" />
          <circle cx="66" cy="18" r="9" fill="#FFC53D" />
          <circle cx="134" cy="18" r="9" fill="#FFC53D" />
        </g>
      )}
      {creature.extra === 'asas' && (
        <g>
          <ellipse cx="30" cy="118" rx="22" ry="36" transform="rotate(-22 30 118)" fill={color} opacity="0.72" />
          <ellipse cx="170" cy="118" rx="22" ry="36" transform="rotate(22 170 118)" fill={color} opacity="0.72" />
        </g>
      )}

      {/* Feet */}
      <ellipse cx="72" cy="178" rx="20" ry="10" fill={color} />
      <ellipse cx="128" cy="178" rx="20" ry="10" fill={color} />

      {/* Body */}
      <rect x="40" y="48" width="120" height="128" rx="58" fill={color} />

      {/* Belly highlight */}
      <ellipse cx="100" cy="146" rx="34" ry="24" fill="#ffffff" opacity="0.35" />

      {/* Eyes */}
      {eyeXs.map((x) => (
        <g key={x}>
          <circle cx={x} cy="98" r="15" fill="#ffffff" />
          <circle cx={x} cy="100" r="7" fill={ink} />
          <circle cx={x + 2.5} cy="97.5" r="2" fill="#ffffff" />
        </g>
      ))}

      {/* Smile */}
      <path d="M82 126 Q100 144 118 126" stroke={ink} strokeWidth="5" fill="none" strokeLinecap="round" />
    </svg>
  );
};
