import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { SubmissionCalendar } from "../../../src/account/types";
import type { AccountCalendarState } from "../../../src/webview/protocol/account";
import { Icon } from "../../components/icons";
import { postAccount } from "../../vscodeApi";
import { profileNumbers } from "./ProfileProgress";

const dayMs = 86_400_000;
const calendarKeyOffsets: Partial<Record<string, number>> = {
  ArrowLeft: -7,
  ArrowRight: 7,
  ArrowUp: -1,
  ArrowDown: 1,
};

function buildHeatmapSegment(
  start: number,
  end: number,
  startIndex: number,
  dayCounts: Record<string, number>,
) {
  const length = (end - start) / dayMs + 1;
  const offset = (new Date(start).getUTCDay() + 6) % 7;
  const months: Array<{ key: string; month: number; week: number }> = [];
  const days = Array.from({ length }, (_, i) => {
    const date = new Date(start + i * dayMs);
    const key = date.toISOString().slice(0, 10);
    const week = Math.floor((offset + i) / 7);
    if (i === 0 || date.getUTCDate() === 1) {
      // Leave the month header uncrowded when the range starts late in a month.
      if (i && months.length === 1 && week < 3) months.pop();
      months.push({ key: key.slice(0, 7), month: date.getUTCMonth() + 1, week });
    }
    const count = dayCounts[key] ?? 0;
    const level = [0, 2, 5, 10].filter((threshold) => count > threshold).length;
    return {
      index: startIndex + i,
      key,
      week,
      weekday: (offset + i) % 7,
      count,
      level,
      label: `${key} · ${profileNumbers.format(count)} 次提交`,
    };
  });
  return { key: `${start}-${end}`, days, months, weeks: Math.ceil((offset + length) / 7) };
}

function SubmissionHeatmap({ data }: { data: SubmissionCalendar }) {
  const scroll = useRef<HTMLDivElement>(null);
  const [inspected, setInspected] = useState<number>();
  const { days, segments } = useMemo(() => {
    const start = Date.parse(`${data.startDate}T00:00:00Z`);
    const end = Date.parse(`${data.endDate}T00:00:00Z`);
    const length = (end - start) / dayMs + 1;
    if (!Number.isInteger(length) || length < 1 || length > 367) {
      return { days: [], segments: [] };
    }

    const startDate = new Date(start);
    const splitMonthOffset = startDate.getUTCDate() > 15 ? 7 : 6;
    const split = Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + splitMonthOffset, 1);
    const ranges = split > start && split <= end
      ? [[start, split - dayMs], [split, end]] as const
      : [[start, end]] as const;

    let cursor = 0;
    const segments = ranges.map(([segStart, segEnd]) => {
      const segment = buildHeatmapSegment(segStart, segEnd, cursor, data.days);
      cursor += segment.days.length;
      return segment;
    });
    return { days: segments.flatMap((segment) => segment.days), segments };
  }, [data]);

  useEffect(() => {
    if (scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth;
  }, [data.startDate, data.endDate]);

  const selected = inspected ?? days.length - 1;
  if (!days.length) return <p className="plan-profile-note">提交记录暂不可用。</p>;
  const maxWeeks = Math.max(...segments.map((segment) => segment.weeks));

  return (
    <>
      <div
        className="plan-calendar-scroll"
        ref={scroll}
        role="region"
        aria-label="每日提交热力图"
        style={{ "--plan-calendar-max-weeks": maxWeeks } as CSSProperties}
      >
        <div className="plan-calendar-segments">
          {segments.map((segment) => (
            <div className="plan-calendar-grid" key={segment.key} style={{ "--plan-calendar-weeks": segment.weeks } as CSSProperties}>
              {segment.months.map(({ key, month, week }) => (
                <span className="plan-calendar-month" key={key} style={{ gridColumnStart: week + 1 }}>{month}月</span>
              ))}
              {segment.days.map(({ index, key, week, weekday, count, level, label }) => (
                <button
                  key={key}
                  className="plan-calendar-day"
                  type="button"
                  title={label}
                  aria-label={label}
                  data-date={key}
                  data-count={count}
                  data-level={level}
                  tabIndex={selected === index ? 0 : -1}
                  style={{ gridColumn: week + 1, gridRow: weekday + 2 }}
                  onMouseEnter={() => setInspected(index)}
                  onFocus={() => setInspected(index)}
                  onClick={() => setInspected(index)}
                  onKeyDown={(event) => {
                    const offset = calendarKeyOffsets[event.key];
                    if (offset === undefined) return;
                    event.preventDefault();
                    const next = days[index + offset];
                    if (next) scroll.current?.querySelector<HTMLButtonElement>(`[data-date="${next.key}"]`)?.focus();
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <p className="plan-calendar-scroll-note">横向滚动查看完整日历</p>
      <div className="plan-calendar-footer">
        <p className="plan-calendar-day-detail">{days[selected]?.label}</p>
        <div className="plan-calendar-key" aria-hidden="true">
          少
          {[0, 1, 2, 3, 4].map((level) => (
            <span className="plan-calendar-day" data-level={level} key={level} />
          ))}
          多
        </div>
      </div>
    </>
  );
}

export function ProfileCalendar({ calendar }: { calendar?: AccountCalendarState }) {
  const year = calendar?.year;
  const years = [...new Set([...(calendar?.activeYears ?? []), ...(year === undefined ? [] : [year])])]
    .sort((a, b) => b - a);
  const data = calendar?.data;

  return (
    <section className="plan-profile-section plan-calendar" aria-labelledby="plan-calendar-heading">
      <div className="plan-calendar-header">
        <h2 id="plan-calendar-heading">提交记录</h2>
        <select id="plan-calendar-year" aria-label="提交记录时间范围" value={year ?? ""}
          disabled={!calendar}
          onChange={(event) => postAccount({
            type: "selectCalendarYear",
            year: event.currentTarget.value ? Number(event.currentTarget.value) : undefined,
          })}>
          <option value="">过去一年</option>
          {years.map((candidate) => <option key={candidate} value={candidate}>{candidate} 年</option>)}
        </select>
      </div>
      {!calendar ? (
        <p className="plan-profile-note">未收到提交记录状态。请重新加载 VS Code 窗口后再试。</p>
      ) : calendar.loading ? (
        <p className="plan-profile-note" role="status">正在读取提交记录…</p>
      ) : calendar.error ? (
        <div className="plan-calendar-error">
          <p className="plan-error" role="alert">{calendar.error}</p>
          <button className="plan-link-button" type="button" onClick={() => postAccount({ type: "selectCalendarYear", year })}>重试</button>
        </div>
      ) : data ? (
        <>
          <dl className="plan-profile-stats plan-calendar-stats">
            <div><dt>提交次数</dt><dd>{profileNumbers.format(data.totalSubmissions)} 次</dd></div>
            <div><dt>活跃天数</dt><dd>{profileNumbers.format(data.activeDays)} 天</dd></div>
            <div><dt>连续提交</dt><dd>{profileNumbers.format(data.streak)} 天</dd></div>
          </dl>
          <p className="plan-calendar-range">{data.startDate} 至 {data.endDate}</p>
          <SubmissionHeatmap key={`${data.startDate}/${data.endDate}`} data={data} />
        </>
      ) : <p className="plan-profile-note">此时段暂无提交记录。</p>}
    </section>
  );
}
