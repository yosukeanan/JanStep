import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { FREE_PLAY_STAGE_ID } from '../../curriculum/stages';
import type { GameConfig } from '../../engine/types';
import { useGameStore } from '../../store/useGameStore';
import { useProgressStore } from '../../store/useProgressStore';
import type { AssistLevel } from '../../store/useProgressStore';
import { Screen, focusRing, primaryButton } from '../home/Screen';
import { RoundResultModal } from '../result/RoundResultModal';
import { GameTable } from '../table/GameTable';

interface Option<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly note: string;
}

const DIFFICULTIES: readonly Option<'easy' | 'normal'>[] = [
  { value: 'easy', label: 'やさしい', note: 'あまり鳴かない相手。はじめての対局におすすめ' },
  { value: 'normal', label: 'ふつう', note: '鳴きや安全な牌選びもしてくる相手' },
];
const LENGTHS: readonly Option<GameConfig['length']>[] = [
  { value: 'single', label: '1局だけ', note: '数分で終わる練習' },
  { value: 'east', label: '東風戦', note: '東1局から東4局まで。最後まで打つとステージ6クリア' },
];
const ASSISTS: readonly Option<AssistLevel>[] = [
  { value: 'full', label: 'フル', note: '警告・役候補・おすすめの捨て牌を表示' },
  { value: 'hint', label: 'ヒント', note: '警告と、上がりまでの近さだけを表示' },
  { value: 'off', label: 'なし', note: '自分の力だけで打つ' },
];

function Choices<T extends string>({ legend, name, options, value, onChange }: {
  legend: ReactNode;
  name: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-lg font-bold">{legend}</legend>
      <div className="grid gap-2 sm:auto-cols-fr sm:grid-flow-col">
        {options.map((option) => {
          const isSelected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isSelected}
              data-testid={`free-${name}-${option.value}`}
              onClick={() => onChange(option.value)}
              className={`min-h-14 rounded-lg border-2 px-3 py-2 text-left ${focusRing} ${
                isSelected ? 'border-white bg-white text-emerald-950' : 'border-emerald-600 bg-emerald-900'
              }`}
            >
              <span className="block font-bold">
                <span aria-hidden="true" className="mr-1.5">{isSelected ? '●' : '○'}</span>
                {option.label}
              </span>
              <span className="block text-xs">{option.note}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** フリー対局。開始画面で条件を選んで打つ */
export function FreePlay({ createSeed, navigate }: { createSeed: () => number; navigate: (hash: string) => void }) {
  const { game, startGame, dispatch, leaveGame } = useGameStore();
  const { assistLevel, setAssistLevel, clearStage } = useProgressStore();
  const [difficulty, setDifficulty] = useState<'easy' | 'normal'>('easy');
  const [length, setLength] = useState<GameConfig['length']>('east');
  const [isPlaying, setPlaying] = useState(false);

  // ブラウザの「戻る」を含め、どの経路で離れてもCPUの予約を残さない
  useEffect(() => leaveGame, [leaveGame]);

  const isEastFinished = isPlaying && game.phase === 'GAME_END' && game.config.length === 'east';
  useEffect(() => {
    if (isEastFinished) clearStage(FREE_PLAY_STAGE_ID);
  }, [isEastFinished, clearStage]);

  const start = () => {
    startGame({ seed: createSeed(), humanSeat: 0, cpuDifficulty: difficulty, length });
    setPlaying(true);
  };
  const goHome = () => navigate('#/');

  if (isPlaying) {
    return (
      <GameTable
        onExit={goHome}
        renderResult={(finished) => (
          <RoundResultModal
            game={finished}
            seat={0}
            outcome={
              isEastFinished
                ? { status: 'cleared', title: '東風戦を完走！', message: '最後まで打ち切りました。ステージ6クリアです。' }
                : undefined
            }
            onNext={() => dispatch({ type: 'NEXT_ROUND' })}
            onRetry={finished.phase === 'GAME_END' ? start : undefined}
            onExit={goHome}
          />
        )}
      />
    );
  }

  return (
    <Screen
      testId="free-setup"
      title="フリー東風戦"
      eyebrow={`ステージ${FREE_PLAY_STAGE_ID}`}
      lead="コンピュータ3人との対局です。相手や長さを選んで始めましょう。"
      footer={
        <button type="button" onClick={start} data-testid="free-start" className={`${primaryButton} w-full`}>
          対局をはじめる
        </button>
      }
    >
      <Choices legend="対局の長さ" name="length" options={LENGTHS} value={length} onChange={setLength} />
      <Choices legend="相手の強さ" name="difficulty" options={DIFFICULTIES} value={difficulty} onChange={setDifficulty} />
      <Choices legend="補助輪（対局中も変えられます）" name="assist" options={ASSISTS} value={assistLevel} onChange={setAssistLevel} />
    </Screen>
  );
}
