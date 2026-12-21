const p = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
};

export function EyeIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function EditIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

export function TrashIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

export function IdCardIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <circle cx="8" cy="11" r="2.2" />
      <path d="M5.5 16.5c.6-1.4 1.5-2 2.5-2s1.9.6 2.5 2" />
      <path d="M14 10h5" />
      <path d="M14 14h5" />
    </svg>
  );
}

export function DownloadIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

export function PrintIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <polyline points="6 9 6 2 18 2 18 9" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="8" />
    </svg>
  );
}

export function CheckIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

export function HamburgerIcon({ size = 18 }) {
  return (
    <svg {...p} width={size} height={size}>
      <line x1="3" y1="6" x2="21" y2="6" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="18" x2="21" y2="18" />
    </svg>
  );
}

export function CloseIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

export function UserPlusIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="8.5" cy="7" r="4" />
      <line x1="20" y1="8" x2="20" y2="14" />
      <line x1="23" y1="11" x2="17" y2="11" />
    </svg>
  );
}

export function DashboardIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <rect x="3" y="3" width="7" height="9" rx="1" />
      <rect x="14" y="3" width="7" height="5" rx="1" />
      <rect x="14" y="12" width="7" height="9" rx="1" />
      <rect x="3" y="16" width="7" height="5" rx="1" />
    </svg>
  );
}

export function UsersIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

export function ClipboardCheckIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="m9 14 2 2 4-4" />
    </svg>
  );
}

export function CalendarIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

export function FileChartIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="17" x2="8" y2="13" />
      <line x1="12" y1="17" x2="12" y2="11" />
      <line x1="16" y1="17" x2="16" y2="15" />
    </svg>
  );
}

export function BuildingIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <rect x="4" y="2" width="16" height="20" rx="2" />
      <path d="M9 22v-4h6v4" />
      <path d="M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01" />
    </svg>
  );
}

export function ShieldIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

export function LockIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

export function PaletteIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
      <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
      <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
      <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
    </svg>
  );
}

export function SlidersIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <line x1="4" y1="21" x2="4" y2="14" />
      <line x1="4" y1="10" x2="4" y2="3" />
      <line x1="12" y1="21" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12" y2="3" />
      <line x1="20" y1="21" x2="20" y2="16" />
      <line x1="20" y1="12" x2="20" y2="3" />
      <line x1="1" y1="14" x2="7" y2="14" />
      <line x1="9" y1="8" x2="15" y2="8" />
      <line x1="17" y1="16" x2="23" y2="16" />
    </svg>
  );
}

export function ActivityIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    </svg>
  );
}

export function KeyIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <circle cx="7.5" cy="15.5" r="5.5" />
      <path d="m21 2-9.6 9.6" />
      <path d="m15.5 7.5 3 3L22 7l-3-3" />
    </svg>
  );
}

export function CopyIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

export function ArrowUpIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <polyline points="18 15 12 9 6 15" />
    </svg>
  );
}

export function ArrowDownIcon({ size = 16 }) {
  return (
    <svg {...p} width={size} height={size}>
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

export const MENU_ICON_OPTIONS = [
  { key: 'dashboard', label: 'Dashboard Grid' },
  { key: 'employees', label: 'Users / Team' },
  { key: 'attendance', label: 'Clipboard Check' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'reports', label: 'Report Chart' },
  { key: 'company', label: 'Company Building' },
  { key: 'idcards', label: 'ID Badge' },
  { key: 'shield', label: 'Shield Admin' },
  { key: 'palette', label: 'Palette' },
  { key: 'sliders', label: 'Settings Sliders' },
  { key: 'activity', label: 'Activity Pulse' },
  { key: 'lock', label: 'Security Lock' },
];

export function MenuIcon({ name, size = 16 }) {
  switch (name) {
    case 'dashboard': return <DashboardIcon size={size} />;
    case 'employees': return <UsersIcon size={size} />;
    case 'attendance': return <ClipboardCheckIcon size={size} />;
    case 'calendar': return <CalendarIcon size={size} />;
    case 'reports': return <FileChartIcon size={size} />;
    case 'company': return <BuildingIcon size={size} />;
    case 'idcards': return <IdCardIcon size={size} />;
    case 'shield': return <ShieldIcon size={size} />;
    case 'palette': return <PaletteIcon size={size} />;
    case 'sliders': return <SlidersIcon size={size} />;
    case 'activity': return <ActivityIcon size={size} />;
    case 'lock': return <LockIcon size={size} />;
    default: return <DashboardIcon size={size} />;
  }
}
