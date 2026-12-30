import { useEffect, useState } from 'react';
import { currentGuide, evaluateScenario } from '../../curriculum/evaluator';
import type { ScenarioOutcome } from '../../curriculum/evaluator';
import { STAGES } from '../../curriculum/stages';
import type { Stage } from '../../curriculum/stages';
import { useGameStore } from '../../store/useGameStore';
import { useProgressStore } from '../../store/useProgressStore';
import { RoundResultModal } from '../result/RoundResultModal';
import { GameTable } from '../table/GameTable';
import { StageGuide } from './StageGuide';
import { StageIntro } from './StageIntro';

type Navigate = (hash: string) => void;

/** 1シナリオ分の対局。シナリオごとに key を変えてマウントし直すこと */
function ScenarioPlay({ stage, index, onAdvance, onReview, navigate }: {
  stage: Stage;
  index: number;
  onAdvance: () => void;
  onReview: () => void;
  navigate: Navigate;
}) {
  const game = useGameStore((s) => s.game);
  const dispatch = useGameStore((s) => s.dispatch);
  const clearStage = useProgressStore((s) => s.clearStage);
  const scenario = stage.scenarios[index];

  // 局の途中で一度失敗したら、その後の進み方にかかわらず、やり直すまで失敗のままにする
  const [failure, setFailure] = useState<ScenarioOutcome | null>(null);
  const latest = evaluateScenario(scenario, game);
  if (latest.status === 'failed' && failure === null) setFailure(latest);
  const outcome = failure ?? latest;

  const isCleared = outcome.status === 'cleared';
  const isLast = index === stage.scenarios.length - 1;
  useEffect(() => {
    if (isCleared && isLast) clearStage(stage.id);
  }, [isCleared, isLast, stage.id, clearStage]);

  const retry = () => {
    dispatch({ type: 'RETRY_STAGE' });
    setFailure(null);
  };
  const guide = currentGuide(scenario, game);
  const nextStage = STAGES.find((s) => s.id === stage.id + 1);
  const goHome = () => navigate('#/');

  const next = !isCleared
    ? { label: '解説を読み直す', go: onReview }
    : !isLast
      ? { label: '次の問題へ', go: onAdvance }
      : nextStage
        ? { label: `次のステージへ（ステージ${nextStage.id}）`, go: () => navigate(`#/stage/${nextStage.id}`) }
        : { label: 'フリー東風戦へ', go: () => navigate('#/free') };

  return (
    <GameTable
      onExit={goHome}
      title={`ステージ${stage.id}`}
      guide={
        <StageGuide
          scenario={scenario}
          position={`${index + 1}/${stage.scenarios.length}`}
          outcome={outcome}
          text={guide?.text ?? null}
          onRetry={retry}
        />
      }
      highlightTypes={outcome.status === 'in_progress' ? guide?.highlightTypes : undefined}
      renderResult={(finished) => (
        <RoundResultModal
          game={finished}
          seat={0}
          outcome={{
            status: isCleared ? 'cleared' : 'failed',
            title: !isCleared ? 'もう一度やってみよう' : isLast ? 'ステージクリア！' : 'できました！',
            message: outcome.message,
          }}
          nextLabel={next.label}
          onNext={next.go}
          onRetry={retry}
          onExit={goHome}
        />
      )}
    />
  );
}

/** 解説 → シナリオを順に対局 → ステージクリア。ステージごとに key を変えてマウントし直すこと */
export function StageScreen({ stage, navigate }: { stage: Stage; navigate: Navigate }) {
  const startGame = useGameStore((s) => s.startGame);
  const leaveGame = useGameStore((s) => s.leaveGame);
  /** null は解説を表示中 */
  const [index, setIndex] = useState<number | null>(null);

  // ブラウザの「戻る」を含め、どの経路で離れてもCPUの予約を残さない
  useEffect(() => leaveGame, [leaveGame]);

  const play = (i: number) => {
    startGame(stage.scenarios[i].config);
    setIndex(i);
  };
  if (index === null) return <StageIntro stage={stage} onStart={() => play(0)} />;
  return (
    <ScenarioPlay
      key={index}
      stage={stage}
      index={index}
      onAdvance={() => play(index + 1)}
      onReview={() => {
        leaveGame();
        setIndex(null);
      }}
      navigate={navigate}
    />
  );
}
