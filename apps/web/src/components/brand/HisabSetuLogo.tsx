export function HisabSetuLogo({
  variant = 'horizontal',
  surface = 'dark',
  showTagline = false,
  size = 36,
}: {
  variant?: 'horizontal' | 'icon';
  surface?: 'dark' | 'light' | 'auto';
  showTagline?: boolean;
  size?: number;
}) {
  const isDarkSurface = surface === 'dark';
  const isAuto = surface === 'auto';

  const leftPillarClass = isDarkSurface
    ? 'fill-white'
    : isAuto
      ? 'fill-[#11161A] dark:fill-white'
      : 'fill-[#11161A]';

  const rightPillarClass = isDarkSurface
    ? 'fill-[#86EFAC]/90'
    : isAuto
      ? 'fill-[#243B5A] dark:fill-[#A3F738]'
      : 'fill-[#243B5A]';

  const bridgeClass = isDarkSurface
    ? 'fill-[#A3F738]'
    : isAuto
      ? 'fill-[#11161A] dark:fill-[#A3F738]'
      : 'fill-[#11161A]';

  const barsClass = isDarkSurface
    ? 'fill-[#A3F738]'
    : isAuto
      ? 'fill-[#11161A] dark:fill-[#A3F738]'
      : 'fill-[#11161A]';

  const wordHisabClass = isDarkSurface
    ? 'text-white'
    : isAuto
      ? 'text-[#11161A] dark:text-white'
      : 'text-[#11161A]';

  const wordSetuClass = isDarkSurface
    ? 'text-[#A3F738]'
    : isAuto
      ? 'text-[#243B5A] dark:text-[#A3F738]'
      : 'text-[#243B5A]';

  const taglineClass = isDarkSurface
    ? 'text-slate-300'
    : isAuto
      ? 'text-slate-500 dark:text-slate-300'
      : 'text-slate-500';

  const iconSvg = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Left H Pillar */}
      <rect x="10" y="10" width="12" height="44" rx="6" className={leftPillarClass} />
      {/* Right H Pillar */}
      <rect x="42" y="10" width="12" height="44" rx="6" className={rightPillarClass} />
      {/* Rising Analytics Bars */}
      <rect x="25" y="42" width="4" height="10" rx="2" className={barsClass} />
      <rect x="31" y="37" width="4" height="15" rx="2" className={barsClass} />
      <rect x="37" y="32" width="4" height="20" rx="2" className={barsClass} />
      {/* Bridge Swoosh ("Setu") */}
      <path
        d="M6 39C18 24 38 20 58 26C43 27 24 31 11 43L6 39Z"
        className={bridgeClass}
      />
    </svg>
  );

  if (variant === 'icon') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-xl p-1 ${
          isDarkSurface
            ? 'border border-white/15 bg-[#181F25]'
            : isAuto
              ? 'border border-border bg-surface'
              : 'border border-slate-200 bg-white'
        }`}
      >
        {iconSvg}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2.5">
      {iconSvg}
      <div className="min-w-0">
        <p className="font-heading text-lg font-bold leading-none tracking-tight">
          <span className={wordHisabClass}>Hisab</span>
          <span className={wordSetuClass}>Setu</span>
        </p>
        {showTagline && (
          <p className={`mt-1 truncate text-[11px] leading-none ${taglineClass}`}>
            Your Money. Your Hisab. Your Control.
          </p>
        )}
      </div>
    </div>
  );
}
