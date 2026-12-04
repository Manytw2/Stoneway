import { Check, Clock, Cpu, Terminal, X } from "lucide-react";
import { useId, useState } from "react";
import {
  DistributionChart,
  type DistributionBucket,
} from "./distributionChart";

export interface ResultMetric {
  value: string;
  unit: string;
  beatsPercent?: number;
  buckets?: readonly DistributionBucket[];
  currentBucketIndex?: number;
}

export interface ResultComparison {
  inputText?: string;
  output?: string;
  expected?: string;
  stdout?: string;
}

interface SubmissionMetadata {
  language?: string;
  submittedAt?: { label: string; dateTime: string };
}

interface TestCount {
  passed?: number;
  total?: number;
}

export type PanelResult =
  | ({
      kind: "accepted";
      title?: string;
      runtime?: ResultMetric;
      memory?: ResultMetric;
    } & SubmissionMetadata &
      TestCount)
  | ({
      kind: "wrong-answer";
      title?: string;
      comparison?: ResultComparison;
      error?: string;
    } & SubmissionMetadata &
      TestCount)
  | ({
      kind: "compile-error" | "runtime-error";
      title?: string;
      diagnostic: string;
    } & SubmissionMetadata)
  | {
      kind: "test";
      passed: boolean;
      neutral?: boolean;
      title?: string;
      runtimeText?: string;
      diagnostic?: string;
      error?: string;
      comparison?: ResultComparison;
    };

export interface ResultPanelProps {
  result: PanelResult;
}

const metrics = [
  { id: "runtime", label: "执行用时分布", Icon: Clock },
  { id: "memory", label: "消耗内存分布", Icon: Cpu },
] as const;

function ResultDistribution({
  runtime,
  memory,
}: {
  runtime?: ResultMetric;
  memory?: ResultMetric;
}) {
  const [activeId, setActiveId] = useState<"runtime" | "memory">(
    runtime ? "runtime" : "memory",
  );
  const values = { runtime, memory };
  const activeMeta = metrics.find((m) => m.id === activeId) ?? metrics[0];
  const activeMetric = values[activeId];

  return (
    <section className="rp-distribution" aria-label="性能分布">
      <div className="rp-metric-grid" role="group" aria-label="分布指标">
        {metrics.map((metric) => {
          const { id, label, Icon } = metric;
          const data = values[id];
          if (!data) {
            return null;
          }
          return (
            <button
              key={id}
              type="button"
              className="rp-metric"
              aria-pressed={id === activeId}
              onClick={() => setActiveId(id)}
            >
              <span className="rp-metric-label">
                <Icon size={15} aria-hidden="true" />
                {label}
              </span>
              <span className="rp-metric-stats">
                <span className="rp-measure">
                  <strong>{data.value}</strong> {data.unit}
                </span>
                {data.beatsPercent !== undefined && (
                  <span className="rp-beats">
                    击败 <strong>{data.beatsPercent.toFixed(2)}%</strong>
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {activeMetric?.buckets && activeMetric.buckets.length > 0 ? (
        <DistributionChart
          key={activeId}
          buckets={activeMetric.buckets}
          currentBucketIndex={activeMetric.currentBucketIndex ?? -1}
          label={activeMeta.label}
        />
      ) : activeMetric?.beatsPercent !== undefined ? (
        <div className="rp-percentile-fallback">
          <div className="rp-percentile-track">
            <div
              className="rp-percentile-fill"
              style={{
                width: `${Math.max(0, Math.min(100, activeMetric.beatsPercent))}%`,
              }}
            />
          </div>
          <span className="rp-percentile-note">
            击败了 {activeMetric.beatsPercent.toFixed(2)}% 的同语言提交
          </span>
        </div>
      ) : null}
    </section>
  );
}

function Comparison({
  data,
  passed,
  neutral,
}: {
  data: ResultComparison;
  passed: boolean;
  neutral?: boolean;
}) {
  const showDiff = !passed && !neutral && data.output !== undefined && data.expected !== undefined;
  return (
    <div className="rp-comparison">
      {data.inputText !== undefined && (
        <div className="rp-field">
          <h3>输入</h3>
          <pre className="rp-value">{data.inputText}</pre>
        </div>
      )}
      {data.output !== undefined && (
        <div className="rp-field">
          <h3>输出</h3>
          <pre className="rp-value" data-tone={showDiff ? "error" : undefined}>
            {data.output}
          </pre>
        </div>
      )}
      {data.expected !== undefined && (
        <div className="rp-field">
          <h3>预期结果</h3>
          <pre
            className="rp-value"
            data-tone={showDiff || passed ? "success" : undefined}
          >
            {data.expected}
          </pre>
        </div>
      )}
      {data.stdout && (
        <div className="rp-field">
          <h3>标准输出</h3>
          <pre className="rp-value">{data.stdout}</pre>
        </div>
      )}
    </div>
  );
}

export function ResultPanel({ result }: ResultPanelProps) {
  const headingId = useId();
  const isTest = result.kind === "test";
  const passed = result.kind === "accepted" || (isTest && result.passed);
  const neutral = isTest && Boolean(result.neutral);
  const hasDiagnostic =
    result.kind === "compile-error" ||
    result.kind === "runtime-error" ||
    (isTest && Boolean(result.diagnostic));
  const VerdictIcon = passed ? Check : hasDiagnostic ? Terminal : X;
  const title =
    result.title ??
    (passed
      ? "通过"
      : result.kind === "compile-error"
        ? "编译错误"
        : result.kind === "runtime-error"
          ? "执行出错"
          : "解答错误");
  const verdictTone = passed ? "success" : neutral ? "neutral" : "error";
  const diagnostic =
    result.kind === "compile-error" || result.kind === "runtime-error"
      ? result.diagnostic
      : isTest
        ? result.diagnostic
        : undefined;
  const errorMessage =
    result.kind === "wrong-answer" || isTest ? result.error : undefined;

  return (
    <article
      lang="zh-CN"
      className="rp-theme rp-panel"
      aria-labelledby={headingId}
    >
      <header className="rp-header" data-verdict={verdictTone}>
        <p className="rp-panel-name">{isTest ? "测试结果" : "提交结果"}</p>
        <div className="rp-verdict-row">
          <span className="rp-verdict-icon">
            <VerdictIcon size={19} aria-hidden="true" />
          </span>
          <h2 id={headingId}>{title}</h2>
          {isTest && result.runtimeText && (
            <span className="rp-summary">执行用时: {result.runtimeText}</span>
          )}
          {"total" in result &&
            typeof result.passed === "number" &&
            typeof result.total === "number" && (
              <span className="rp-summary">
                {result.passed} / {result.total} 个通过的测试用例
              </span>
            )}
        </div>
        {!isTest && (result.language || result.submittedAt) && (
          <p className="rp-metadata">
            {result.language && (
              <span className="rp-language">{result.language}</span>
            )}
            {result.language && result.submittedAt && (
              <span aria-hidden="true">·</span>
            )}
            {result.submittedAt && (
              <span>
                提交于{" "}
                <time dateTime={result.submittedAt.dateTime}>
                  {result.submittedAt.label}
                </time>
              </span>
            )}
          </p>
        )}
      </header>

      <div className="rp-body">
        {errorMessage && (
          <pre className="rp-diagnostic" role="alert">
            {errorMessage}
          </pre>
        )}
        {result.kind === "accepted" && (result.runtime || result.memory) && (
          <ResultDistribution runtime={result.runtime} memory={result.memory} />
        )}
        {diagnostic && <pre className="rp-diagnostic">{diagnostic}</pre>}
        {"comparison" in result && result.comparison && (
          <Comparison
            data={result.comparison}
            passed={passed}
            neutral={neutral}
          />
        )}
      </div>
    </article>
  );
}
