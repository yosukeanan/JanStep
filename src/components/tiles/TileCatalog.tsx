import { useState } from 'react';
import type { ReactNode } from 'react';
import { ALL_TILE_TYPES, formatTile, parseTiles, suitOf } from '../../engine/tiles';
import type { Suit, TileType } from '../../engine/types';
import { MahjongTile } from './MahjongTile';
import type { TileSize } from './MahjongTile';

const GROUPS: readonly { suit: Suit; title: string; note: string }[] = [
  { suit: 'm', title: '萬子（マンズ）', note: '漢数字が書かれた牌' },
  { suit: 'p', title: '筒子（ピンズ）', note: '丸の数が数字を表す牌' },
  { suit: 's', title: '索子（ソーズ）', note: '竹の本数が数字を表す牌（1だけは鳥の絵）' },
  { suit: 'z', title: '字牌（ジハイ）', note: '風牌の東南西北と、三元牌の白發中' },
];

const SIZES: readonly { size: TileSize; label: string }[] = [
  { size: 'sm', label: '小' },
  { size: 'md', label: '中' },
  { size: 'lg', label: '大' },
];

const TOGGLES = [
  { key: 'showBadge', label: '読みバッジ' },
  { key: 'highlighted', label: '有効牌' },
  { key: 'danger', label: '危険' },
  { key: 'faceDown', label: '裏向き' },
  { key: 'rotated', label: '横向き' },
] as const;
type ToggleKey = (typeof TOGGLES)[number]['key'];

const SAMPLE = parseTiles('5p')[0];
const STATE_SAMPLES = [
  { label: '通常', props: {} },
  { label: '選択中', props: { selected: true } },
  { label: '有効牌', props: { highlighted: true } },
  { label: '危険', props: { danger: true } },
  { label: '有効＋危険', props: { highlighted: true, danger: true } },
  { label: '選択＋危険', props: { selected: true, danger: true } },
  { label: '選択不可', props: { disabled: true } },
  { label: '裏向き', props: { faceDown: true } },
  { label: '横向き', props: { rotated: true } },
];
const SAMPLE_HAND = parseTiles('119m1378p1678s567z');
const SAMPLE_RIVER = parseTiles('9m2p5s7z');

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="text-sm text-emerald-100">{note}</p>
      </div>
      {children}
    </section>
  );
}

const chip = (active: boolean) =>
  `min-h-11 rounded-lg border px-3 text-sm font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
    active ? 'border-white bg-white text-emerald-950' : 'border-emerald-500 bg-emerald-900 text-white'
  }`;

/** 牌カタログ（34種の一覧と、各表示状態の確認） */
export function TileCatalog({ onBack }: { onBack?: () => void }) {
  const [size, setSize] = useState<TileSize>('lg');
  const [toggles, setToggles] = useState<Record<ToggleKey, boolean>>({
    showBadge: true,
    highlighted: false,
    danger: false,
    faceDown: false,
    rotated: false,
  });
  const [selected, setSelected] = useState<TileType | null>(null);
  const [handIndex, setHandIndex] = useState<number | null>(null);

  return (
    <main className="min-h-dvh bg-emerald-950 text-white">
      <div className="mx-auto max-w-4xl space-y-8 py-4">
        <header className="space-y-2 px-4">
          {onBack && (
            <button type="button" onClick={onBack} data-testid="back-home" className={chip(false)}>
              ← もどる
            </button>
          )}
          <h1 className="text-2xl font-bold">牌カタログ</h1>
          <p className="text-sm text-emerald-100">麻雀で使う牌は全部で34種類。牌をタップすると選択できます。</p>
        </header>

        <div className="space-y-3 px-4">
          <div role="group" aria-label="牌の大きさ" className="flex flex-wrap gap-2">
            {SIZES.map((s) => (
              <button
                key={s.size}
                type="button"
                aria-pressed={size === s.size}
                onClick={() => setSize(s.size)}
                className={`${chip(size === s.size)} min-w-14`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div role="group" aria-label="表示の切り替え" className="flex flex-wrap gap-2">
            {TOGGLES.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={toggles[key]}
                onClick={() => setToggles((t) => ({ ...t, [key]: !t[key] }))}
                className={chip(toggles[key])}
              >
                {toggles[key] ? '✓ ' : ''}
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-8 px-4" data-testid="catalog-all">
          {GROUPS.map(({ suit, title, note }) => (
            <Section key={suit} title={title} note={note}>
              <ul className="flex flex-wrap gap-x-2 gap-y-4">
                {ALL_TILE_TYPES.filter((t) => suitOf(t) === suit).map((type) => (
                  <li key={type} className="flex min-w-11 flex-col items-center gap-1">
                    <MahjongTile
                      type={type}
                      size={size}
                      {...toggles}
                      selected={selected === type}
                      onClick={() => setSelected((s) => (s === type ? null : type))}
                    />
                    {!toggles.faceDown && <span className="text-xs">{formatTile(type).name}</span>}
                  </li>
                ))}
              </ul>
            </Section>
          ))}
        </div>

        <div className="px-4">
          <Section title="牌の状態" note="色だけでなく、枠・位置・マークでも見分けられます。">
            <ul className="flex flex-wrap items-end gap-x-3 gap-y-10 pt-3" data-testid="catalog-states">
              {STATE_SAMPLES.map(({ label, props }) => (
                <li key={label} className="flex w-20 flex-col items-center gap-1">
                  <MahjongTile type={SAMPLE} size="lg" {...props} />
                  <span className="text-xs">{label}</span>
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <div className="px-4">
          <Section title="河での並び" note="横向きの牌はリーチ宣言牌です。">
            <div className="flex items-end gap-0.5" data-testid="catalog-river">
              {SAMPLE_RIVER.map((type, i) => (
                <MahjongTile key={type} type={type} size="sm" rotated={i === 2} danger={i === 1} />
              ))}
            </div>
          </Section>
        </div>

        <section className="space-y-4">
          <div className="px-4">
            <h2 className="text-lg font-bold">手牌14枚の並び</h2>
            <p className="text-sm text-emerald-100">スマホの幅でも横スクロールなしで収まります。</p>
          </div>
          <div className="mx-auto flex max-w-2xl gap-px px-1 pt-2" data-testid="catalog-hand">
            {SAMPLE_HAND.map((type, i) => (
              <div key={i} className="min-w-0 flex-1">
                <MahjongTile
                  type={type}
                  fluid
                  showBadge={toggles.showBadge}
                  selected={handIndex === i}
                  onClick={() => setHandIndex((h) => (h === i ? null : i))}
                />
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
