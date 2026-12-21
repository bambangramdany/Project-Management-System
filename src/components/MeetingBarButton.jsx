// Tombol di bar atas ruang meeting. Di HP (< 640px) memakai label pendek supaya bar tetap satu baris.
export default function MeetingBarButton({ label, short, onClick, disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={label} aria-label={label}
      className="shrink-0 whitespace-nowrap rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold hover:bg-white/20 disabled:opacity-50 sm:px-2.5 sm:py-1.5 sm:text-xs">
      <span className="sm:hidden">{short || label}</span>
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}
