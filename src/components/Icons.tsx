import type { ReactNode } from "react";

type IconProps = { className?: string };

function Svg({ children, className }: IconProps & { children: ReactNode }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export function TreeIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="6" r="2.2" />
      <circle cx="6.5" cy="17" r="2.2" />
      <circle cx="17.5" cy="17" r="2.2" />
      <path d="M12 8.2v3.2M12 11.4 6.5 14.8M12 11.4l5.5 3.4" />
    </Svg>
  );
}

export function MapIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M9 4.5 4.5 6.2v13.1L9 17.6l6 1.9 4.5-1.7V4.7L15 6.4 9 4.5Z" />
      <path d="M9 4.5v13.1M15 6.4v13.1" />
    </Svg>
  );
}

export function TimelineIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M7 5v14" />
      <circle cx="7" cy="8" r="1.6" />
      <circle cx="7" cy="16" r="1.6" />
      <path d="M11 8h7M11 16h5" />
    </Svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="11" cy="11" r="5.5" />
      <path d="m15.2 15.2 4 4" />
    </Svg>
  );
}

export function StoriesIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6.5 5.5h8.2A2.3 2.3 0 0 1 17 7.8v11.2H8.2A1.7 1.7 0 0 1 6.5 17.3V5.5Z" />
      <path d="M6.5 17.3A1.7 1.7 0 0 0 8.2 19H17" />
      <path d="M9.2 9h5.2M9.2 12.2h5.2" />
    </Svg>
  );
}

export function MoreIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="6" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function MeIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="9" r="3" />
      <path d="M6.2 18.2c1.2-2.4 3.2-3.6 5.8-3.6s4.6 1.2 5.8 3.6" />
    </Svg>
  );
}

export function LocateIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2" />
    </Svg>
  );
}

export function MoonIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M15.2 4.4A7.4 7.4 0 1 0 19.6 14 6 6 0 0 1 15.2 4.4Z" />
    </Svg>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="3.4" />
      <path d="M12 3.5v1.8M12 18.7v1.8M3.5 12h1.8M18.7 12h1.8M6 6l1.3 1.3M16.7 16.7 18 18M18 6l-1.3 1.3M7.3 16.7 6 18" />
    </Svg>
  );
}
