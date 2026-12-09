// Stage 18 (AD-033): drawn ornaments of the Christmas catalog (satin ribbon,
// bow divider, pine sprig), in SVG so they stay sharp and weigh nothing.

export function Ribbon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 220 160" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="nt-satin" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d4313a" />
          <stop offset=".45" stopColor="#9d141c" />
          <stop offset=".7" stopColor="#c8232c" />
          <stop offset="1" stopColor="#7c0d14" />
        </linearGradient>
      </defs>
      <path
        d="M34 -12 C 42 30, 92 52, 132 44 S 196 34, 236 96 L 236 136 C 200 78, 166 70, 132 78 S 58 64, 50 -12 Z"
        fill="url(#nt-satin)"
      />
      <path d="M44 -6 C 54 32, 98 50, 134 44 S 196 40, 232 100" fill="none" stroke="#f3a0a5" strokeOpacity=".4" strokeWidth="2" />
    </svg>
  );
}

export function BowDivider({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 240 24" aria-hidden="true" focusable="false">
      <path d="M0 12 H96 M144 12 H240" stroke="currentColor" strokeWidth="1" />
      <path
        d="M120 12 C 112 2, 98 4, 102 12 C 98 20, 112 22, 120 12 C 128 2, 142 4, 138 12 C 142 20, 128 22, 120 12 M120 12 L 112 23 M120 12 L 128 23"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function PineSprig({ className }: { className?: string }) {
  const nodes = Array.from({ length: 13 }, (_, i) => i);
  return (
    <svg className={className} viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <path d="M8 112 C 40 84, 70 56, 112 14" fill="none" stroke="#5b3a22" strokeWidth="2.6" strokeLinecap="round" />
      <g strokeLinecap="round">
        {nodes.map((i) => {
          const x = 12 + i * 7.6;
          const y = 108 - i * 7.2;
          const len = 15 - Math.abs(i - 5) * 0.7;
          return (
            <g key={i} stroke={i % 2 ? "#2c5a2a" : "#1f4a22"} strokeWidth="2">
              <path d={`M${x} ${y} l ${-len * 0.55} ${-len}`} />
              <path d={`M${x} ${y} l ${-len * 0.2} ${-len * 0.95}`} />
              <path d={`M${x} ${y} l ${len} ${len * 0.35}`} />
              <path d={`M${x} ${y} l ${len * 0.95} ${-len * 0.1}`} />
            </g>
          );
        })}
      </g>
      <circle cx="28" cy="98" r="6.5" fill="#b3121b" />
      <circle cx="39" cy="104" r="5.5" fill="#d42a33" />
      <circle cx="24" cy="108" r="5" fill="#9b0f17" />
      <circle cx="26.5" cy="96" r="1.6" fill="#fff" fillOpacity=".55" />
    </svg>
  );
}

// "Condições especiais para pedidos acima de 10 unidades", the catalog seal.
export function BulkSeal({ units, className }: { units: number; className?: string }) {
  return (
    <div className={`nt-seal ${className ?? ""}`}>
      <span className="nt-seal-a">Condições especiais</span>
      <span className="nt-seal-b">para pedidos acima de</span>
      <span className="nt-seal-c">{units} unidades</span>
    </div>
  );
}
