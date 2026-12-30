import type { Lesson, Stage } from '../../curriculum/stages';
import { parseTiles } from '../../engine/tiles';
import { useProgressStore } from '../../store/useProgressStore';
import { Screen, StatusBadge, primaryButton } from '../home/Screen';
import { MahjongTile } from '../tiles/MahjongTile';

/** 組ごとに間を空けて並べる。14枚でも折り返さず、幅に合わせて縮む */
function LessonTiles({ groups, showBadge }: { groups: readonly string[]; showBadge: boolean }) {
  const tiles = groups.map(parseTiles);
  return (
    <div className="flex gap-2 pt-1" style={{ maxWidth: `${tiles.flat().length * 2.75 + groups.length * 0.5}rem` }}>
      {tiles.map((group, i) => (
        <div key={i} className="flex min-w-0" style={{ flex: group.length }}>
          {group.map((type, j) => (
            <span key={j} className="min-w-0 flex-1"><MahjongTile type={type} fluid showBadge={showBadge} /></span>
          ))}
        </div>
      ))}
    </div>
  );
}

function LessonCard({ lesson, showBadge }: { lesson: Lesson; showBadge: boolean }) {
  return (
    <li className="space-y-2 rounded-xl border border-emerald-700 bg-emerald-900 p-4">
      <h2 className="text-lg font-bold">{lesson.title}</h2>
      <p className="text-sm leading-relaxed">{lesson.body}</p>
      {lesson.tiles && <LessonTiles groups={lesson.tiles} showBadge={showBadge} />}
    </li>
  );
}

/** 対局の前に読む解説 */
export function StageIntro({ stage, onStart }: { stage: Stage; onStart: () => void }) {
  const { clearedStages, showBadge } = useProgressStore();
  const isCleared = clearedStages.includes(stage.id);
  return (
    <Screen
      testId="stage-intro"
      eyebrow={<>ステージ{stage.id}{isCleared && <StatusBadge done>クリア済み</StatusBadge>}</>}
      title={stage.title}
      lead={stage.summary}
      footer={
        <button type="button" onClick={onStart} data-testid="stage-start" className={`${primaryButton} w-full`}>
          はじめる
        </button>
      }
    >
      <ol className="grid gap-3 md:grid-cols-2">
        {stage.lessons.map((lesson) => <LessonCard key={lesson.title} lesson={lesson} showBadge={showBadge} />)}
      </ol>
      <section className="space-y-2">
        <h2 className="text-lg font-bold">練習する内容（全{stage.scenarios.length}問）</h2>
        <ol className="space-y-1 text-sm">
          {stage.scenarios.map(({ id, title }, i) => (
            <li key={id}><span className="mr-2 font-bold text-amber-200">{i + 1}</span>{title}</li>
          ))}
        </ol>
      </section>
    </Screen>
  );
}
