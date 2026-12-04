import { useState } from "react";
import type {
  ExecutionReport,
  MetricDistribution,
} from "../../../src/execution/types";
import type {
  ResultsMessage,
  ResultsState,
} from "../../../src/webview/protocol/results";
import { Frame } from "../../components/frame";
import { Icon } from "../../components/icons";
import { postResults, useHostState } from "../../vscodeApi";
import {
  ResultPanel,
  type PanelResult,
  type ResultComparison,
  type ResultMetric,
} from "./resultPanel";

type ResultTab = "cases" | "test" | "submit";

function splitMetricValue(raw?: string): { value: string; unit: string } {
  if (!raw) {
    return { value: "--", unit: "" };
  }
  const match = raw.trim().match(/^([\d.]+)\s*(.*)$/);
  return match ? { value: match[1], unit: match[2] } : { value: raw, unit: "" };
}

function formatSubmitTime(
  timestamp?: number,
): { label: string; dateTime: string } | undefined {
  if (!timestamp) {
    return undefined;
  }
  const date = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    label: `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`,
    dateTime: date.toISOString(),
  };
}

function findClosestBucketIndex(distribution?: MetricDistribution): number {
  if (!distribution || distribution.currentValue === undefined || !distribution.bins.length) {
    return -1;
  }
  const { bins, currentValue } = distribution;
  let bestIndex = 0;
  let bestDiff = Math.abs(bins[0].value - currentValue);
  for (let i = 1; i < bins.length; i++) {
    const diff = Math.abs(bins[i].value - currentValue);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIndex = i;
    }
  }
  return bestIndex;
}

function buildMetric(
  rawValue: string | undefined,
  percentile: number | undefined,
  distribution: MetricDistribution | undefined,
): ResultMetric | undefined {
  if (!rawValue && percentile === undefined && !distribution?.bins.length) {
    return undefined;
  }
  const { value, unit } = splitMetricValue(rawValue);
  return {
    value,
    unit,
    beatsPercent: percentile,
    buckets: distribution?.bins.map((bin) => ({
      label: bin.label,
      percent: bin.percentage,
    })),
    currentBucketIndex: findClosestBucketIndex(distribution),
  };
}

function buildComparison(report: ExecutionReport): ResultComparison | undefined {
  if (
    report.input === undefined &&
    report.output === undefined &&
    report.expected === undefined &&
    report.stdout === undefined
  ) {
    return undefined;
  }
  return {
    inputText: report.input,
    output: report.output,
    expected: report.expected,
    stdout: report.stdout,
  };
}

function toPanelResult(report: ExecutionReport): PanelResult {
  const title = report.statusLabel || report.status;
  const diagnostic = report.compileError || report.runtimeError;
  const comparison = buildComparison(report);

  if (report.kind === "test") {
    return {
      kind: "test",
      passed: report.tone === "accepted",
      neutral: report.tone === "neutral",
      title,
      runtimeText: report.runtime,
      diagnostic,
      error: report.error,
      comparison,
    };
  }

  const submittedAt = formatSubmitTime(report.submittedAt);
  const language = report.lang
    ? report.lang.charAt(0).toUpperCase() + report.lang.slice(1)
    : undefined;

  if (diagnostic) {
    return {
      kind: report.compileError ? "compile-error" : "runtime-error",
      title,
      diagnostic,
      language,
      submittedAt,
    };
  }

  if (report.tone === "accepted") {
    return {
      kind: "accepted",
      title,
      language,
      submittedAt,
      passed: report.passedCases,
      total: report.totalCases,
      runtime: buildMetric(
        report.runtime,
        report.runtimePercentile,
        report.runtimeDistribution,
      ),
      memory: buildMetric(
        report.memory,
        report.memoryPercentile,
        report.memoryDistribution,
      ),
    };
  }

  return {
    kind: "wrong-answer",
    title,
    language,
    submittedAt,
    passed: report.passedCases,
    total: report.totalCases,
    comparison,
    error: report.error,
  };
}

function ResultsView({ state }: { state: ResultsState }) {
  const [tab, setTab] = useState<ResultTab>(
    state.running?.kind ?? state.result?.kind ?? "cases",
  );
  const problem = state.problem;
  const report = tab === "cases" ? undefined : state.results?.[tab];
  const running = state.running?.kind === tab ? state.running : undefined;
  const selected =
    state.selectedCase === undefined
      ? undefined
      : problem?.cases[state.selectedCase];
  const chooseCase = (index?: number) => {
    if (problem)
      postResults({
        type: "selectCase",
        app: problem.app,
        problemId: problem.id,
        index,
      });
  };
  return (
    <Frame surface="results">
      <header className="plan-results-heading">
        <h1>{state.file?.name ?? "测试用例与结果"}</h1>
        <p>
          {state.file
            ? `#${state.file.problemId} · ${state.file.app === "leetcode.cn" ? "leetcode.cn" : "leetcode.com"}`
            : "在原生 Java 编辑器中打开解法文件"}
          {problem?.name ? ` · ${problem.name}` : ""}
        </p>
      </header>
      <nav className="plan-tabs" aria-label="判题反馈">
        <button
          className={tab === "cases" ? "selected" : ""}
          onClick={() => setTab("cases")}
        >
          <Icon name="checks" size={14} />
          测试用例
        </button>
        <button
          className={tab === "test" ? "selected" : ""}
          onClick={() => setTab("test")}
        >
          <Icon name="terminal" size={14} />
          测试结果
        </button>
        <button
          className={tab === "submit" ? "selected" : ""}
          onClick={() => setTab("submit")}
        >
          <Icon name="history" size={14} />
          提交结果
        </button>
      </nav>
      {state.error && (
        <p className="plan-error" role="alert">
          {state.error}
        </p>
      )}
      {tab === "cases" ? (
        <div className="plan-cases">
          {problem ? (
            <>
              <div className="plan-case-tabs">
                <button
                  className={state.selectedCase === undefined ? "selected" : ""}
                  onClick={() => chooseCase()}
                >
                  平台默认用例
                </button>
                {problem.cases.map((_, index) => (
                  <button
                    key={index}
                    className={state.selectedCase === index ? "selected" : ""}
                    onClick={() => chooseCase(index)}
                  >
                    Case {index + 1}
                  </button>
                ))}
              </div>
              {selected ? (
                <>
                  <label>输入</label>
                  <pre>{selected.input}</pre>
                  {selected.output !== undefined && (
                    <>
                      <label>预期输出</label>
                      <pre>{selected.output}</pre>
                    </>
                  )}
                </>
              ) : (
                <p className="plan-result-note">
                  尚未选择样例，Test 将使用力扣默认用例。
                </p>
              )}
              <p className="plan-result-note">
                在 Java 编辑器点击 Test 试跑当前用例，点击 Submit 独立正式提交。
              </p>
            </>
          ) : (
            <div className="plan-empty">
              <Icon name="checks" size={26} />
              <p>查找并关联题目后，在这里选择样例。</p>
            </div>
          )}
        </div>
      ) : running ? (
        <div className="plan-running" role="status">
          <span className="plan-spinner" />
          <strong>
            {running.kind === "test" ? "正在试跑…" : "正在正式判题…"}
          </strong>
          <span>
            #{running.file.problemId} · {running.file.name}
          </span>
        </div>
      ) : report ? (
        <div className="plan-report">
          <ResultPanel result={toPanelResult(report)} />
        </div>
      ) : (
        <div className="plan-empty">
          <Icon name="terminal" size={26} />
          <p>{tab === "test" ? "请先执行代码" : "还没有提交结果"}</p>
        </div>
      )}
    </Frame>
  );
}

export function Results() {
  const state = useHostState<ResultsMessage>() ?? {};
  return (
    <ResultsView
      key={`${state.file?.uri ?? "none"}:${state.running?.requestId ?? state.result?.requestId ?? "idle"}`}
      state={state}
    />
  );
}
