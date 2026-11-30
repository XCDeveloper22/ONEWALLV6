export function SpotifyIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.502 17.31c-.216.354-.675.465-1.028.249-2.816-1.72-6.36-2.109-10.535-1.155-.404.092-.806-.161-.898-.565-.092-.404.16-.806.565-.898 4.568-1.044 8.487-.595 11.648 1.337.353.216.464.676.248 1.032zm1.468-3.266c-.272.442-.851.581-1.292.309-3.224-1.981-8.138-2.555-11.951-1.398-.497.151-1.022-.13-1.172-.627-.151-.497.13-1.022.627-1.173 4.356-1.322 9.772-.682 13.479 1.596.441.272.58.85.309 1.293zm.126-3.401c-3.865-2.295-10.242-2.507-13.932-1.387-.592.18-1.219-.154-1.399-.747-.18-.592.154-1.219.747-1.399 4.236-1.286 11.277-1.037 15.724 1.602.533.317.708 1.006.391 1.539-.316.534-1.006.709-1.531.392z" />
    </svg>
  );
}

export function SpotifyEqualizer({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-end gap-[2px] h-3 shrink-0 ${className}`}
      aria-hidden="true"
    >
      <span className="w-[2.5px] h-2.5 rounded-full bg-[#1DB954] animate-pulse" />
      <span className="w-[2.5px] h-3 rounded-full bg-[#1DB954] animate-pulse [animation-delay:150ms]" />
      <span className="w-[2.5px] h-1.5 rounded-full bg-[#1DB954] animate-pulse [animation-delay:300ms]" />
    </span>
  );
}
