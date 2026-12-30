import { memo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { HAKU, HATSU, CHUN, formatTile, numberOf, suitOf } from '../../engine/tiles';
import type { TileType } from '../../engine/types';

export type TileSize = 'sm' | 'md' | 'lg';

export interface MahjongTileProps {
  type: TileType;
  size?: TileSize;
  /** 数字・読み仮名を牌の下に表示する（図柄は隠さない） */
  showBadge?: boolean;
  /** 選択中。枠が付き、上に持ち上がる */
  selected?: boolean;
  /** 有効牌 */
  highlighted?: boolean;
  /** フリテン・危険牌 */
  danger?: boolean;
  faceDown?: boolean;
  /** 横向き（リーチ宣言牌・鳴き牌）。回転後の寸法で領域を確保する */
  rotated?: boolean;
  /** size を無視して親の幅いっぱいに広がる。縦横比は 3:4（rotated なら 4:3）＋バッジ分 */
  fluid?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  testId?: string;
}

// 牌は 60×80 の座標系で描く。
const W = 60;
const H = 80;
const BADGE_H = 22;
const SIZE_PX: Record<TileSize, number> = { sm: 27, md: 39, lg: 60 };

const INK = '#1c1917';
const RED = '#c81e1e';
const GREEN = '#137a3a';
const BLUE = '#1e40af';
const FACE = '#fffdf5';
const MINCHO =
  '"Hiragino Mincho ProN", "Yu Mincho", YuMincho, "Noto Serif CJK JP", "Noto Serif JP", "MS PMincho", serif';
const GOTHIC = '"Hiragino Sans", "Yu Gothic", "Noto Sans CJK JP", "Noto Sans JP", Meiryo, sans-serif';

// ───────────────────────── 図柄 ─────────────────────────

function Kanji({ y, size, color, children }: { y: number; size: number; color: string; children: string }) {
  return (
    <text x={W / 2} y={y} fontSize={size} fill={color} fontFamily={MINCHO} fontWeight={700} textAnchor="middle">
      {children}
    </text>
  );
}

type Dot = readonly [x: number, y: number, color: string];

const PINS: Record<number, { r: number; dots: readonly Dot[] }> = {
  2: { r: 14, dots: [[30, 22, GREEN], [30, 58, BLUE]] },
  3: { r: 11, dots: [[15, 17, BLUE], [30, 40, RED], [45, 63, GREEN]] },
  4: { r: 11.5, dots: [[16, 21, BLUE], [44, 21, GREEN], [16, 59, GREEN], [44, 59, BLUE]] },
  5: { r: 10.5, dots: [[15, 18, BLUE], [45, 18, GREEN], [30, 40, RED], [15, 62, GREEN], [45, 62, BLUE]] },
  6: {
    r: 9.5,
    dots: [[18, 16, GREEN], [42, 16, GREEN], [18, 43, RED], [42, 43, RED], [18, 65, RED], [42, 65, RED]],
  },
  7: {
    r: 8.2,
    dots: [
      [13, 14, GREEN], [30, 21, GREEN], [47, 28, GREEN],
      [19, 47, RED], [41, 47, RED], [19, 67, RED], [41, 67, RED],
    ],
  },
  8: { r: 8, dots: [14, 31.3, 48.7, 66].flatMap((y): Dot[] => [[19, y, BLUE], [41, y, BLUE]]) },
  9: {
    r: 7.9,
    dots: ([[16, GREEN], [40, RED], [64, BLUE]] as const).flatMap(([y, color]) =>
      [12.5, 30, 47.5].map((x): Dot => [x, y, color]),
    ),
  },
};

function PinFace({ n }: { n: number }) {
  if (n === 1) {
    return (
      <g>
        <circle cx={30} cy={40} r={24.5} fill={GREEN} />
        <circle cx={30} cy={40} r={20.5} fill={FACE} />
        {Array.from({ length: 8 }, (_, i) => (
          <ellipse key={i} cx={30} cy={27} rx={4.2} ry={6} fill={BLUE} transform={`rotate(${i * 45} 30 40)`} />
        ))}
        <circle cx={30} cy={40} r={9.5} fill={FACE} />
        <circle cx={30} cy={40} r={7.5} fill={RED} />
      </g>
    );
  }
  const { r, dots } = PINS[n];
  return (
    <g>
      {dots.map(([x, y, color]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r={r} fill={color} />
          <circle cx={x} cy={y} r={r * 0.58} fill="none" stroke={FACE} strokeWidth={r * 0.2} />
        </g>
      ))}
    </g>
  );
}

/** 竹1本: 両端の座標と色 */
type Stick = readonly [x1: number, y1: number, x2: number, y2: number, color: string];

/** 縦の竹 */
const bamboo = (x: number, cy: number, length: number, color = GREEN): Stick => [
  x, cy - length / 2, x, cy + length / 2, color,
];
const COLUMNS = [12, 30, 48];

const SOUS: Record<number, readonly Stick[]> = {
  2: [bamboo(30, 22, 29), bamboo(30, 58, 29)],
  3: [bamboo(30, 22, 29), bamboo(16, 58, 29), bamboo(44, 58, 29)],
  4: [bamboo(16, 22, 29), bamboo(44, 22, 29), bamboo(16, 58, 29), bamboo(44, 58, 29)],
  5: [
    bamboo(13, 22, 29), bamboo(47, 22, 29), bamboo(30, 40, 29, RED), bamboo(13, 58, 29), bamboo(47, 58, 29),
  ],
  6: [22, 58].flatMap((y) => COLUMNS.map((x) => bamboo(x, y, 29))),
  7: [bamboo(30, 16, 18, RED), ...[40, 64].flatMap((y) => COLUMNS.map((x) => bamboo(x, y, 18)))],
  // 上段が M、下段が W
  8: [
    [8.5, 9, 8.5, 35, GREEN], [17, 10, 26.5, 34, GREEN], [43, 10, 33.5, 34, GREEN], [51.5, 9, 51.5, 35, GREEN],
    [8.5, 45, 8.5, 71, GREEN], [26.5, 46, 17, 70, GREEN], [33.5, 46, 43, 70, GREEN], [51.5, 45, 51.5, 71, GREEN],
  ],
  9: [16, 40, 64].flatMap((y) => COLUMNS.map((x, i) => bamboo(x, y, 18, i === 1 ? RED : GREEN))),
};

function BambooStick({ stick: [x1, y1, x2, y2, color], thickness = 1 }: { stick: Stick; thickness?: number }) {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI - 90;
  return (
    <g transform={`translate(${(x1 + x2) / 2} ${(y1 + y2) / 2}) rotate(${angle}) scale(${thickness} 1)`} fill={color}>
      <rect x={-3.7} y={-length / 2} width={7.4} height={length} rx={2} />
      {[-length / 2, -1.7, length / 2 - 3.4].map((y) => (
        <rect key={y} x={-5} y={y} width={10} height={3.4} rx={1.7} />
      ))}
      <path d={`M0 ${-length / 2 + 4.5}V-3M0 3V${length / 2 - 4.5}`} stroke={FACE} strokeWidth={1.3} />
    </g>
  );
}

/** 一索の鳥 */
function BirdFace() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {/* 尾羽 */}
      <g fill="none" strokeWidth={4.5}>
        <path d="M31 47C39 52 45 60 48 71" stroke={GREEN} />
        <path d="M28 49C33 55 36 63 37 73" stroke={RED} />
        <path d="M34 44C43 46 50 51 54 59" stroke={BLUE} />
      </g>
      {/* 脚 */}
      <path d="M22 50V66M22 66L15 70M22 66L27 70" fill="none" stroke={RED} strokeWidth={2.6} />
      {/* 胴と頭 */}
      <path d="M13 21C10 33 9 45 19 51C29 56 40 50 42 38C35 38 28 33 26 21Z" fill={GREEN} />
      <circle cx={20} cy={18} r={8.5} fill={GREEN} />
      {/* 翼 */}
      <path d="M22 36C30 41 40 36 52 23C53 38 42 50 28 47C23 45 21 41 22 36Z" fill={BLUE} />
      <path d="M29 42C36 41 42 37 47 32" fill="none" stroke={FACE} strokeWidth={1.8} />
      {/* くちばし・とさか・目 */}
      <path d="M12.5 15L4 20L13 22Z" fill={RED} />
      <path d="M17 10C15 6 18 5 20 8C21 4 25 4 24 8C28 6 30 9 26 12Z" fill={RED} />
      <circle cx={18} cy={17} r={2.8} fill={FACE} />
      <circle cx={17.6} cy={17} r={1.4} fill={INK} />
    </g>
  );
}

const TileFace = memo(function TileFace({ type }: { type: TileType }) {
  const { name } = formatTile(type);
  const n = numberOf(type);
  switch (suitOf(type)) {
    case 'm':
      return (
        <>
          <Kanji y={36} size={32} color={INK}>{name[0]}</Kanji>
          <Kanji y={71} size={35} color={RED}>{name[1]}</Kanji>
        </>
      );
    case 'p':
      return <PinFace n={n} />;
    case 's':
      return n === 1 ? <BirdFace /> : (
        // 八索は斜めの竹が密集するので、M/W の形が潰れないよう細くする
        SOUS[n].map((stick, i) => <BambooStick key={i} stick={stick} thickness={n === 8 ? 0.78 : 1} />)
      );
    case 'z':
      if (type === HAKU) {
        return (
          <g fill="none" stroke={BLUE}>
            <rect x={11} y={13} width={38} height={54} rx={2} strokeWidth={4} />
            <rect x={17} y={19} width={26} height={42} rx={1} strokeWidth={1.5} />
          </g>
        );
      }
      return (
        <Kanji y={58} size={50} color={type === HATSU ? GREEN : type === CHUN ? RED : INK}>{name}</Kanji>
      );
  }
});

const TileBack = () => (
  <g>
    <rect x={1} y={1} width={W - 2} height={H - 2} rx={6} fill="#c2700f" stroke="#7c3f06" strokeWidth={2} />
    <rect x={8} y={8} width={W - 16} height={H - 16} rx={3} fill="none" stroke="#fde3b0" strokeWidth={2} />
    <path d="M30 24L42 40L30 56L18 40Z" fill="none" stroke="#fde3b0" strokeWidth={2.5} />
  </g>
);

// ───────────────────────── 状態表示 ─────────────────────────

/** 上辺をまたぐ状態アイコン。図柄の余白にだけ重なる */
function StateMark({ x, children }: { x: number; children: ReactNode }) {
  return <g transform={`translate(${x} -6)`}>{children}</g>;
}

// ───────────────────────── 本体 ─────────────────────────

/**
 * 麻雀牌。onClick があるときだけ button になり、タップ領域の高さを44px以上確保する。
 * 状態アイコンと選択時の持ち上がりは領域の上へ少しはみ出すので、親で overflow を切らないこと。
 */
export function MahjongTile({
  type,
  size = 'md',
  showBadge = false,
  selected,
  highlighted = false,
  danger = false,
  faceDown = false,
  rotated = false,
  fluid = false,
  onClick,
  disabled = false,
  className = '',
  testId,
}: MahjongTileProps) {
  const { name, reading, short } = formatTile(type);
  // 裏向きの牌に有効牌・危険の印を付けると中身の手がかりになるため出さない
  const showHighlight = highlighted && !faceDown;
  const showDanger = danger && !faceDown;

  const boxW = rotated ? H : W;
  const boxH = rotated ? W : H;
  const totalH = boxH + (showBadge ? BADGE_H : 0);
  const both = showHighlight && showDanger;

  const label = [
    faceDown ? '裏向きの牌' : name,
    // button では aria-pressed が選択状態を伝える
    selected && !onClick && '選択中',
    showHighlight && '有効牌',
    showDanger && '危険牌',
  ]
    .filter(Boolean)
    .join('、');

  const svg = (
    <svg
      viewBox={`0 0 ${boxW} ${totalH}`}
      aria-hidden="true"
      className="block h-auto w-full overflow-visible transition-transform duration-150 select-none motion-reduce:transition-none"
      style={{ transform: selected ? 'translateY(-12%)' : undefined, opacity: disabled ? 0.5 : undefined }}
    >
      <g transform={rotated ? `translate(0 ${W}) rotate(-90)` : undefined}>
        {faceDown ? (
          <TileBack />
        ) : (
          <>
            <rect x={1} y={1} width={W - 2} height={H - 2} rx={6} fill={FACE} stroke="#8c857b" strokeWidth={2} />
            <TileFace type={type} />
          </>
        )}
      </g>
      {showHighlight && (
        <rect x={2} y={2} width={boxW - 4} height={boxH - 4} rx={5} fill="none" stroke="#059669" strokeWidth={4} />
      )}
      {showDanger && (
        <rect
          x={2} y={2} width={boxW - 4} height={boxH - 4} rx={5}
          fill="none" stroke="#dc2626" strokeWidth={4} strokeDasharray="9 5"
        />
      )}
      {selected && (
        <rect
          x={-1} y={-1} width={boxW + 2} height={boxH + 2} rx={8}
          fill="none" stroke="#f59e0b" strokeWidth={5}
        />
      )}
      {showHighlight && (
        <StateMark x={both ? boxW / 2 - 13 : boxW / 2}>
          <circle r={10} fill="#059669" stroke="#fff" strokeWidth={2} />
          <circle r={4.5} fill="none" stroke="#fff" strokeWidth={3} />
        </StateMark>
      )}
      {showDanger && (
        <StateMark x={both ? boxW / 2 + 13 : boxW / 2}>
          <path d="M0 -13L13 9H-13Z" fill="#dc2626" stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
          <path d="M0 -6V1M0 5V5.2" stroke="#fff" strokeWidth={3.4} strokeLinecap="round" />
        </StateMark>
      )}
      {showBadge && !faceDown && (
        <g>
          <rect x={boxW / 2 - W / 2 + 1} y={boxH + 2} width={W - 2} height={BADGE_H - 2} rx={5} fill="#292524" />
          <text
            x={boxW / 2} y={boxH + (suitOf(type) === 'z' ? 17.5 : 19)} fontSize={suitOf(type) === 'z' ? 18 : 20} fill="#fff"
            fontFamily={GOTHIC} fontWeight={700} textAnchor="middle"
          >
            {suitOf(type) === 'z' ? reading : numberOf(type)}
          </text>
        </g>
      )}
    </svg>
  );

  const width = fluid ? '100%' : `${(SIZE_PX[size] * boxW) / W}px`;
  const shared = {
    'aria-label': label,
    'data-tile': faceDown ? undefined : short,
    'data-testid': testId,
    style: { width } satisfies CSSProperties,
  };

  if (onClick) {
    return (
      <button
        type="button"
        {...shared}
        onClick={onClick}
        disabled={disabled}
        aria-pressed={selected}
        className={`inline-flex min-h-11 shrink-0 cursor-pointer touch-manipulation items-center rounded-sm align-top focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-sky-400 disabled:cursor-not-allowed ${className}`}
      >
        {svg}
      </button>
    );
  }
  return (
    <span role="img" {...shared} className={`inline-block shrink-0 align-top ${className}`}>
      {svg}
    </span>
  );
}
