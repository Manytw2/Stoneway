import { useEffect, useRef, useState, type KeyboardEvent } from "react";

export interface DistributionBucket {
  label: string;
  percent: number;
}

interface DistributionChartProps {
  buckets: readonly DistributionBucket[];
  currentBucketIndex: number;
  label: string;
}

const chartHeight = 216;
const plotLeft = 42;
const plotTop = 28;
const plotBottom = 186;
const percentFormat = new Intl.NumberFormat("zh-CN", {
  maximumFractionDigits: 2,
});

export function DistributionChart({
  buckets,
  currentBucketIndex,
  label,
}: DistributionChartProps) {
  const chartRef = useRef<SVGSVGElement>(null);
  const bucketRefs = useRef<(SVGGElement | null)[]>([]);
  const [width, setWidth] = useState(520);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [tabIndex, setTabIndex] = useState(Math.max(0, currentBucketIndex));

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) {
        setWidth(Math.round(entry.contentRect.width));
      }
    });
    observer.observe(chart);
    return () => observer.disconnect();
  }, []);

  if (!buckets.length) {
    return null;
  }

  const peak = Math.max(0, ...buckets.map(({ percent }) => percent));
  const tickStep =
    [1, 2, 5, 10, 20, 25].find((step) => peak <= step * 2.85) ?? 25;
  const tickCount = Math.max(3, Math.ceil(peak / tickStep));
  const plotMax = tickStep * tickCount;
  const plotWidth = Math.max(width - plotLeft - 10, 1);
  const band = plotWidth / Math.max(buckets.length, 1);
  const barWidth = Math.min(10, band * 0.52);
  const xAt = (index: number) => plotLeft + band * (index + 0.5);
  const yAt = (percent: number) =>
    plotBottom - (percent / plotMax) * (plotBottom - plotTop);
  const barTop = (percent: number) =>
    Math.min(yAt(percent), plotBottom - Math.min(barWidth, 4));

  const longestLabel = Math.max(
    0,
    ...buckets.map(({ label: text }) => text.length),
  );
  const labelGap = Math.max(52, longestLabel * 7 + 16);
  const labelCount = Math.min(
    buckets.length,
    7,
    Math.max(2, Math.floor(plotWidth / labelGap)),
  );
  const labelIndices = Array.from({ length: labelCount }, (_, index) =>
    Math.round((index * (buckets.length - 1)) / Math.max(labelCount - 1, 1)),
  );

  const activeIndex = hoveredIndex ?? focusedIndex;
  const activeBucket = activeIndex === null ? undefined : buckets[activeIndex];
  const tooltipWidth = Math.max(
    88,
    (activeBucket?.label.length ?? 0) * 8 + 20,
  );
  const activeX = activeIndex === null ? plotLeft : xAt(activeIndex);
  const tooltipX =
    activeX + 12 + tooltipWidth <= width - 6
      ? activeX + 12
      : Math.max(4, activeX - 12 - tooltipWidth);
  const tooltipY = activeBucket
    ? Math.max(2, barTop(activeBucket.percent) - 44)
    : 0;

  function handleBucketKey(event: KeyboardEvent<SVGGElement>, index: number) {
    let nextIndex: number;
    switch (event.key) {
      case "ArrowLeft":
        nextIndex = Math.max(0, index - 1);
        break;
      case "ArrowRight":
        nextIndex = Math.min(buckets.length - 1, index + 1);
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = buckets.length - 1;
        break;
      case "Escape":
        setHoveredIndex(null);
        setFocusedIndex(null);
        return;
      default:
        return;
    }
    event.preventDefault();
    setHoveredIndex(null);
    setFocusedIndex(nextIndex);
    bucketRefs.current[nextIndex]?.focus();
  }

  return (
    <svg
      ref={chartRef}
      className="dc-chart"
      viewBox={`0 0 ${width} ${chartHeight}`}
      preserveAspectRatio="none"
      role="group"
      aria-label={label}
    >
      <rect
        className="dc-plot"
        x={plotLeft}
        y={plotTop - 16}
        width={plotWidth}
        height={plotBottom - plotTop + 16}
        rx={9}
      />

      {Array.from({ length: tickCount + 1 }, (_, index) => {
        const tick = index * tickStep;
        const y = yAt(tick);
        return (
          <g key={tick} aria-hidden="true">
            <line
              className="dc-gridline"
              x1={plotLeft}
              x2={plotLeft + plotWidth}
              y1={y}
              y2={y}
            />
            <text
              className="dc-axis-text"
              x={plotLeft - 9}
              y={y}
              textAnchor="end"
              dominantBaseline="middle"
            >
              {tick}%
            </text>
          </g>
        );
      })}

      {buckets.map((bucket, index) => {
        const x = xAt(index);
        const top = barTop(bucket.percent);
        const isCurrent = index === currentBucketIndex;
        return (
          <g
            key={index}
            ref={(element) => {
              bucketRefs.current[index] = element;
            }}
            className="dc-bucket"
            role="img"
            aria-label={`${isCurrent ? "本次提交，" : ""}${bucket.label}，占比 ${percentFormat.format(bucket.percent)}%`}
            tabIndex={
              index === Math.max(0, Math.min(tabIndex, buckets.length - 1))
                ? 0
                : -1
            }
            data-active={activeIndex === index || undefined}
            data-current={isCurrent || undefined}
            onPointerEnter={() => setHoveredIndex(index)}
            onPointerLeave={() => setHoveredIndex(null)}
            onFocus={() => {
              setFocusedIndex(index);
              setTabIndex(index);
            }}
            onBlur={() => setFocusedIndex(null)}
            onKeyDown={(event) => handleBucketKey(event, index)}
          >
            <rect
              className="dc-hit-area"
              x={x - band / 2}
              y={0}
              width={band}
              height={plotBottom}
            />
            <rect
              className="dc-highlight"
              x={x - band / 2}
              y={plotTop - 15}
              width={band}
              height={plotBottom - plotTop + 15}
              rx={4}
            />
            <rect
              className="dc-bar"
              x={x - barWidth / 2}
              y={top}
              width={barWidth}
              height={plotBottom - top}
              rx={barWidth / 2}
            />
            {isCurrent && (
              <g className="dc-marker">
                <circle
                  className="dc-marker-ring"
                  cx={x}
                  cy={top - 13}
                  r={8}
                />
                <circle
                  className="dc-marker-center"
                  cx={x}
                  cy={top - 13}
                  r={2.5}
                />
              </g>
            )}
          </g>
        );
      })}

      {labelIndices.map((index) => {
        const edgeInset = Math.min(8, band / 2);
        const first = index === 0 && buckets.length > 1;
        const last = index === buckets.length - 1 && buckets.length > 1;
        return (
          <text
            key={index}
            aria-hidden="true"
            className="dc-axis-text"
            x={xAt(index) + (first ? -edgeInset : last ? edgeInset : 0)}
            y={plotBottom + 21}
            textAnchor={first ? "start" : last ? "end" : "middle"}
          >
            {buckets[index].label}
          </text>
        );
      })}

      {activeBucket && (
        <g
          className="dc-tooltip"
          transform={`translate(${tooltipX} ${tooltipY})`}
          aria-hidden="true"
        >
          <rect
            className="dc-tooltip-box"
            width={tooltipWidth}
            height={43}
            rx={8}
          />
          <text className="dc-tooltip-label" x={10} y={16}>
            {activeBucket.label}
          </text>
          <text className="dc-tooltip-value" x={10} y={33}>
            占比 {percentFormat.format(activeBucket.percent)}%
          </text>
        </g>
      )}
    </svg>
  );
}
