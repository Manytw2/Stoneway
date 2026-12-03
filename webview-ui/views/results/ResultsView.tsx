import { useState } from "react";
import type { ExecutionReport } from "../../../src/execution/types";
import type { ResultsMessage, ResultsState } from "../../../src/webview/protocol/results";
import { Frame } from "../../components/frame";
import { Icon } from "../../components/icons";
import { postResults, useHostState } from "../../vscodeApi";

type ResultTab = "cases" | "test" | "submit";
function ResultReport({ report }: { report: ExecutionReport }) {
  const firstMessage = report.messages[0];
  const tone = /^Accepted|通过/i.test(firstMessage ?? "")
    ? "accepted"
    : /Wrong|Error|Failed|Exceeded|错误|出错|失败/i.test(firstMessage ?? "")
      ? "rejected"
      : "neutral";
  return (
    <article className="plan-report">
      <div className="plan-report-context">
        <span>{report.kind === "test" ? "测试结果" : "提交结果"}</span>
        <strong>
          #{report.file.problemId} · {report.file.name}
        </strong>
      </div>
      {firstMessage && <h2 className={tone}>{firstMessage}</h2>}
      {report.messages.length > 1 && (
        <ul className="plan-report-messages">
          {report.messages.slice(1).map((message, index) => (
            <li key={index}>{message}</li>
          ))}
        </ul>
      )}
      {report.error && (
        <p className="plan-error" role="alert">
          {report.error}
        </p>
      )}
      {Object.entries(report.sections).map(([label, values]) => (
        <section className="plan-report-section" key={label}>
          <h3>{label}</h3>
          {values.map((value, index) => (
            <pre key={index}>{value}</pre>
          ))}
        </section>
      ))}
      {report.kind === "test" && /Finished/i.test(firstMessage ?? "") && (
        <p className="plan-result-note">
          运行已结束；请对照实际输出与预期输出判断结果。
        </p>
      )}
    </article>
  );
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
        <ResultReport report={report} />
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
