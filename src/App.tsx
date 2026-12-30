import { useEffect, useSyncExternalStore } from 'react';
import { HomeScreen } from './components/home/HomeScreen';
import { YakuCollection } from './components/home/YakuCollection';
import { FreePlay } from './components/stage/FreePlay';
import { StageScreen } from './components/stage/StageScreen';
import { TileCatalog } from './components/tiles/TileCatalog';
import { STAGES } from './curriculum/stages';
import type { RoundResult } from './engine/types';
import { useGameStore } from './store/useGameStore';
import { useProgressStore } from './store/useProgressStore';

// ───────────────────────── 画面の切り替え（location.hash） ─────────────────────────

const HOME = '#/';
const SCREENS = [HOME, '#/free', '#/yaku', '#/tiles', ...STAGES.map((s) => `#/stage/${s.id}`)];

function subscribeHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function navigate(hash: string) {
  location.hash = hash;
  // 本来の hashchange は少し遅れて届く。待つ間に終了後の卓が一瞬見えないよう、すぐに切り替える
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

// ───────────────────────── 対局の補助 ─────────────────────────

/** ?seed=123 があれば山を固定する（E2Eテスト用） */
function createSeed(): number {
  const param = new URLSearchParams(location.search).get('seed');
  return param && /^\d+$/.test(param) ? Number(param) : Math.floor(Math.random() * 2 ** 31);
}

/** 結果は局ごとに新しいオブジェクトなので、記録済みかどうかを参照で見分けられる */
const recordedResults = new WeakSet<RoundResult>();

/** 人間が和了した役を、1局につき1回だけ役図鑑に記録する */
function useRecordYaku() {
  const result = useGameStore((s) => s.game.result);
  const humanSeat = useGameStore((s) => s.game.config.humanSeat);
  useEffect(() => {
    if (!result?.win || result.win.seat !== humanSeat || recordedResults.has(result)) return;
    recordedResults.add(result);
    useProgressStore.getState().recordYaku(result.win.evaluation.yaku.map((y) => y.id));
  }, [result, humanSeat]);
}

export function App() {
  const hash = useSyncExternalStore(subscribeHash, () => location.hash);
  const screen = SCREENS.includes(hash) ? hash : HOME;
  useRecordYaku();

  useEffect(() => {
    if (hash !== screen) history.replaceState(null, '', screen);
  }, [hash, screen]);
  useEffect(() => {
    // 新しいブラウザの scrollTo は Promise を返す。後始末の関数と誤解されないよう、値を返さない
    window.scrollTo(0, 0);
  }, [screen]);

  switch (screen) {
    case HOME:
      return <HomeScreen />;
    case '#/free':
      return <FreePlay createSeed={createSeed} navigate={navigate} />;
    case '#/yaku':
      return <YakuCollection />;
    case '#/tiles':
      return <TileCatalog onBack={() => navigate(HOME)} />;
    default: {
      const stage = STAGES.find((s) => `#/stage/${s.id}` === screen)!;
      return <StageScreen key={stage.id} stage={stage} navigate={navigate} />;
    }
  }
}
