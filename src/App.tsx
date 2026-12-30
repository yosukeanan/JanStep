import { useState } from 'react';
import { GameTable } from './components/table/GameTable';
import { TileCatalog } from './components/tiles/TileCatalog';
import { useGameStore } from './store/useGameStore';

// ホーム画面ができるまで（Issue 5-2）の動作確認用。?seed=123 で山を固定できる
export function App() {
  const [screen, setScreen] = useState<'home' | 'table' | 'catalog'>('home');
  const startGame = useGameStore((s) => s.startGame);

  if (screen === 'table') return <GameTable onExit={() => setScreen('home')} />;
  if (screen === 'catalog') return <TileCatalog onBack={() => setScreen('home')} />;

  const start = () => {
    const seed = Number(new URLSearchParams(location.search).get('seed')) || Math.floor(Math.random() * 2 ** 31);
    startGame({ seed, humanSeat: 0, cpuDifficulty: 'easy', length: 'east' });
    setScreen('table');
  };
  const button = 'min-h-12 w-full max-w-xs rounded-lg border-2 px-4 font-bold';
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-emerald-950 p-4 text-white">
      <h1 className="text-2xl font-bold">雀ステップ</h1>
      <button type="button" onClick={start} className={`${button} border-amber-200 bg-amber-300 text-stone-950`}>対局開始</button>
      <button type="button" onClick={() => setScreen('catalog')} className={`${button} border-emerald-500 bg-emerald-900`}>牌カタログ</button>
    </main>
  );
}
