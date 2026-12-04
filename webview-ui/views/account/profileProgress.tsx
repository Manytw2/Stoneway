import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { AccountProfile } from "../../../src/account/types";
import { difficultyLabels } from "../../components/difficultyBadge";

export const profileNumbers = new Intl.NumberFormat("zh-CN");
export const profilePercent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 });

type DifficultyProgress = NonNullable<AccountProfile["progress"]>["difficulties"][number];
type ProgressPreview = "acceptance" | DifficultyProgress["difficulty"];

function ProgressCaption({ mode, active, detail, children }: {
  mode: "solved" | ProgressPreview;
  active: boolean;
  detail?: string;
  children: ReactNode;
}) {
  return (
    <div className="plan-progress-caption" data-mode={mode} data-active={active} aria-hidden={!active}>
      <div className="plan-progress-caption-center">{children}</div>
      {detail !== undefined && <span className="plan-progress-secondary">{detail}</span>}
    </div>
  );
}

export function ProfileProgress({ progress, submission }: {
  progress: AccountProfile["progress"];
  submission: AccountProfile["submission"];
}) {
  const [gaugeFocused, setGaugeFocused] = useState(false);
  const [preview, setPreview] = useState<ProgressPreview>();
  const [resetting, setResetting] = useState(false);
  const activePreview = useRef<ProgressPreview | undefined>(undefined);
  const resetTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  const difficulties = progress?.difficulties ?? [];
  const difficultyPreview = difficulties.find(({ difficulty }) => difficulty === preview);
  const mode = difficultyPreview?.difficulty
    ?? (submission && (gaugeFocused || preview === "acceptance" || !progress) ? "acceptance" : "solved");
  const neutral = "var(--plan-progress-neutral)";
  const previewAttempted = difficultyPreview?.attempted ?? 0;
  const slices = resetting || !progress?.total ? [
    { weight: 0, fill: 0, track: neutral, tone: neutral },
    { weight: 0, fill: 0, track: neutral, tone: neutral },
    { weight: 1, fill: 0, track: neutral, tone: neutral },
  ] : difficultyPreview ? [
    { weight: difficultyPreview.solved, fill: 1, track: neutral, tone: `var(--plan-progress-${difficultyPreview.difficulty.toLowerCase()})` },
    { weight: previewAttempted, fill: 1, track: neutral, tone: "var(--plan-muted)" },
    { weight: Math.max(0, difficultyPreview.total - difficultyPreview.solved - previewAttempted), fill: 0, track: neutral, tone: neutral },
  ] : difficulties.map(({ difficulty, solved, total }) => {
    const tone = `var(--plan-progress-${difficulty.toLowerCase()})`;
    return { weight: total, fill: total ? Math.min(1, solved / total) : 0, track: tone, tone };
  });
  const totalWeight = slices.reduce((sum, slice) => sum + slice.weight, 0);
  const hasGaps = slices.filter(({ weight }) => weight > 0).length > 1;
  const arcs = [];
  let angle = 0;
  for (const { weight, fill, track, tone } of slices) {
    const width = totalWeight ? 360 * weight / totalWeight : 0;
    const gap = hasGaps ? Math.min(6, width / 2) : 0;
    const length = width - gap;
    arcs.push({ start: `${angle + gap / 2}deg`, length: `${length}deg`, filled: `${fill * length}deg`, track, tone });
    angle += width;
  }

  function showPreview(next: ProgressPreview | undefined) {
    const previous = activePreview.current;
    if (next === previous) return;
    activePreview.current = next;
    setPreview(next);
    // The normal and acceptance captions share the same ring. Only difficulty modes redraw it.
    if (difficulties.some(({ difficulty }) => difficulty === next || difficulty === previous)) {
      window.clearTimeout(resetTimer.current);
      const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setResetting(animate);
      if (animate) resetTimer.current = window.setTimeout(() => setResetting(false), 300);
    }
  }

  return (
    <div className="plan-progress-card">
      <div className="plan-progress-graphic">
        <div className="plan-progress-hover" onMouseEnter={() => submission && showPreview("acceptance")}
          onMouseLeave={() => showPreview(undefined)}>
          <div className="plan-progress-gauge" role="group" aria-label="刷题统计"
            tabIndex={progress && submission ? 0 : undefined}
            onFocus={(event) => setGaugeFocused(event.currentTarget.matches(":focus-visible"))}
            onBlur={() => setGaugeFocused(false)}
            onPointerDown={() => setGaugeFocused(false)}>
            <div className="plan-progress-ring" data-phase={resetting ? "reset" : "ready"} aria-hidden="true">
              {arcs.map(({ start, length, filled, track, tone }, index) => (
                <Fragment key={index}>
                  <span className="plan-progress-arc plan-progress-track" style={{
                    "--plan-arc-start": start, "--plan-arc-length": length, color: track,
                  } as CSSProperties} />
                  <span className="plan-progress-arc plan-progress-fill" style={{
                    "--plan-arc-start": start, "--plan-arc-length": filled, color: tone,
                  } as CSSProperties} />
                </Fragment>
              ))}
            </div>
            <div className="plan-progress-readout" aria-live="polite">
              {progress && (
                <ProgressCaption mode="solved" active={mode === "solved"}
                  detail={progress.attempted === undefined ? undefined : `${profileNumbers.format(progress.attempted)} 尝试中`}>
                  <span className="plan-progress-value">
                    <strong>{profileNumbers.format(progress.solved)}</strong> / {profileNumbers.format(progress.total)}
                  </span>
                  <span>已解答</span>
                </ProgressCaption>
              )}
              {submission && (
                <ProgressCaption mode="acceptance" active={mode === "acceptance"}
                  detail={`${profileNumbers.format(submission.total)} 次提交`}>
                  <strong>{profilePercent.format(submission.total ? submission.accepted / submission.total : 0)}</strong>
                  <span>通过率</span>
                </ProgressCaption>
              )}
              {difficulties.map(({ difficulty, attempted, beats }) => (
                <ProgressCaption key={difficulty} mode={difficulty} active={mode === difficulty}
                  detail={attempted === undefined ? undefined : `${profileNumbers.format(attempted)} 尝试中`}>
                  <span>击败用户</span>
                  <strong>{beats === undefined ? "—" : profilePercent.format(beats / 100)}</strong>
                </ProgressCaption>
              ))}
            </div>
          </div>
        </div>
      </div>
      {difficulties.length > 0 && (
        <dl className="plan-progress-difficulties" aria-label="难度进度">
          {difficulties.map(({ difficulty, solved, total }) => (
            <div key={difficulty} data-tone={difficulty.toLowerCase()} tabIndex={total ? 0 : undefined}
              onMouseEnter={() => total && showPreview(difficulty)} onMouseLeave={() => showPreview(undefined)}
              onFocus={() => total && showPreview(difficulty)} onBlur={() => showPreview(undefined)}>
              <dt>{difficultyLabels[difficulty]}</dt>
              <dd>{`${solved}/${total}`}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
