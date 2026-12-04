import { peopleFor, sizeName, type CakeOption, type CakeSize } from "@/lib/cake";

// Line drawings of the menu sizes, after the catalog page "Escolha o tamanho
// do seu bolo". Sizes of one format share a viewBox, so a bigger cake draws
// bigger next to its smaller siblings.

const W = 140;
const H = 92;
const ROUND_W = 104;
const ROUND_H = 84;
const ROUND_MAX_CM = 25;
const RECT_MAX_CM = 37;

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

// A heart centered on (x, y), flattened by squash to sit on a tilted top.
function heart(x: number, y: number, s: number, squash = 1) {
  const p = (dx: number, dy: number) => `${round2(x + dx * s)},${round2(y + dy * s * squash)}`;
  return `M${p(0, 0.32)} C${p(-0.55, -0.05)} ${p(-0.3, -0.6)} ${p(0, -0.26)} C${p(0.3, -0.6)} ${p(0.55, -0.05)} ${p(0, 0.32)}Z`;
}

function hearts(x: number, y: number, s: number, squash = 1) {
  return [heart(x - s * 1.05, y, s, squash), heart(x, y - s * 0.35 * squash, s, squash), heart(x + s * 1.05, y, s, squash)];
}

// Ruler with a tick every tenth, longer at the ends, like the catalog.
function Ruler({ x, y, width }: { x: number; y: number; width: number }) {
  const ticks = Array.from({ length: 11 }, (_, i) => x + (width * i) / 10);
  return (
    <g className="ck-art-line">
      <path d={`M${round2(x)},${y}H${round2(x + width)}`} />
      {ticks.map((tx, i) => (
        <path key={i} d={`M${round2(tx)},${y}v${i === 0 || i === 10 ? -5 : -2.5}`} />
      ))}
    </g>
  );
}

// Drip line along the front of a round cake: the lower half of an ellipse with a wave.
function roundWave(cx: number, y: number, rx: number, ry: number) {
  const points = Array.from({ length: 41 }, (_, i) => {
    const t = -1 + (2 * i) / 40;
    const px = cx + t * rx;
    const py = y + ry * Math.sqrt(1 - t * t) + 2.2 * Math.sin(t * Math.PI * 4);
    return `${round2(px)},${round2(py)}`;
  });
  return `M${points.join(" L")}`;
}

function frontWave(x: number, y: number, width: number) {
  const points = Array.from(
    { length: 41 },
    (_, i) => `${round2(x + (width * i) / 40)},${round2(y + 2.2 * Math.sin((i / 40) * Math.PI * 8))}`,
  );
  return `M${points.join(" L")}`;
}

function RoundCake({ size }: { size: CakeSize }) {
  const cx = ROUND_W / 2;
  const rx = (88 * size.widthCm) / ROUND_MAX_CM / 2;
  const ry = rx * 0.32;
  const base = 64;
  const top = base - 18;
  return (
    <>
      <Ruler x={cx - rx} y={top - ry - 7} width={rx * 2} />
      <ellipse className="ck-art-plate" cx={cx} cy={base + 2} rx={rx + 7} ry={ry + 4} />
      <path
        className="ck-art-body"
        d={`M${round2(cx - rx)},${top} V${base} A${round2(rx)},${round2(ry)} 0 0 0 ${round2(cx + rx)},${base} V${top}Z`}
      />
      <path className="ck-art-line" d={roundWave(cx, top + 7, rx, ry)} />
      <ellipse className="ck-art-top" cx={cx} cy={top} rx={rx} ry={ry} />
      {hearts(cx, top, Math.max(4.2, rx * 0.15), 0.65).map((d, i) => (
        <path key={i} className="ck-art-line" d={d} />
      ))}
    </>
  );
}

// Retangular and Régua: a box seen from the front-right, like the catalog.
function BoxCake({ size }: { size: CakeSize }) {
  const regua = size.format === "Régua";
  const [depthCm] = (size.measure.match(/\d+/g) ?? ["10"]).map(Number).sort((a, b) => a - b);
  const pxPerCm = regua ? 104 / size.widthCm : 104 / RECT_MAX_CM;
  const front = size.widthCm * pxPerCm;
  const depth = depthCm * pxPerCm * 0.55;
  const dx = depth * 0.55;
  const dy = depth * 0.4;
  const height = regua ? 20 : 17;
  const x0 = (W - front - dx) / 2;
  const base = 74;
  const top = base - height;
  const pt = (x: number, y: number) => `${round2(x)},${round2(y)}`;
  return (
    <>
      <Ruler x={x0 + dx} y={top - dy - 7} width={front} />
      <path
        className="ck-art-plate"
        d={`M${pt(x0 - 7, base + 6)} L${pt(x0 + front + 6, base + 6)} L${pt(x0 + front + dx + 9, base - dy - 1)} L${pt(x0 + dx - 4, base - dy - 1)}Z`}
      />
      <path className="ck-art-body" d={`M${pt(x0, top)} H${round2(x0 + front)} V${base} H${round2(x0)}Z`} />
      <path
        className="ck-art-side"
        d={`M${pt(x0 + front, top)} L${pt(x0 + front + dx, top - dy)} V${round2(base - dy)} L${pt(x0 + front, base)}Z`}
      />
      <path className="ck-art-line" d={frontWave(x0, top + height * 0.42, front)} />
      <path
        className="ck-art-top"
        d={`M${pt(x0, top)} L${pt(x0 + dx, top - dy)} H${round2(x0 + dx + front)} L${pt(x0 + front, top)}Z`}
      />
      {hearts(x0 + dx / 2 + front / 2, top - dy / 2, Math.min(5, dy * 0.45 + 1.5), 0.7).map((d, i) => (
        <path key={i} className="ck-art-line" d={d} />
      ))}
    </>
  );
}

export function CakeArt({ size }: { size: CakeSize }) {
  const round = size.format === "Redondo";
  return (
    <svg className="ck-art" viewBox={round ? `0 0 ${ROUND_W} ${ROUND_H}` : `0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      {round ? <RoundCake size={size} /> : <BoxCake size={size} />}
    </svg>
  );
}

type PickerProps = {
  options: CakeOption[];
  active: CakeSize | null;
  onPick?: (option: CakeOption) => void;
  label: string;
};

// The sizes of one format side by side; with onPick each one is a button.
export function CakeSizePicker({ options, active, onPick, label }: PickerProps) {
  if (options.length === 0) return null;
  return (
    <div className="ck-sizes" role="group" aria-label={label}>
      {options.map((option) => {
        const { size } = option;
        const people = peopleFor(size);
        const name = size.size ?? size.format;
        const content = (
          <>
            <CakeArt size={size} />
            <b>{name}</b>
            <span>{size.measure}</span>
            <span className="ck-sizes-p">
              {people.min} a {people.max} pessoas
            </span>
          </>
        );
        const pressed = active === size;
        return onPick ? (
          <button
            key={name}
            type="button"
            className="ck-size"
            aria-pressed={pressed}
            aria-label={`${sizeName(size)}, ${size.measure}, serve de ${people.min} a ${people.max} pessoas`}
            onClick={() => onPick(option)}
          >
            {content}
          </button>
        ) : (
          <div key={name} className="ck-size" data-active={pressed || undefined}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
