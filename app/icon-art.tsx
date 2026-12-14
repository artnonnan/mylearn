// The app icon: an open book with a rising XP bar, drawn with plain shapes so ImageResponse can render it.
export function IconArt({ size }: { size: number }) {
  const u = size / 100;
  return (
    <div style={{ width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center", background: "#0d1020" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 * u }}>
        <div style={{ display: "flex", gap: 3 * u }}>
          <div style={{ width: 28 * u, height: 36 * u, background: "#fbbf24", borderRadius: `${6 * u}px ${2 * u}px ${2 * u}px ${6 * u}px` }} />
          <div style={{ width: 28 * u, height: 36 * u, background: "#fde68a", borderRadius: `${2 * u}px ${6 * u}px ${6 * u}px ${2 * u}px` }} />
        </div>
        <div style={{ display: "flex", width: 60 * u, height: 8 * u, background: "#2a3260", borderRadius: 4 * u }}>
          <div style={{ width: 40 * u, height: 8 * u, background: "#8b5cf6", borderRadius: 4 * u }} />
        </div>
      </div>
    </div>
  );
}
