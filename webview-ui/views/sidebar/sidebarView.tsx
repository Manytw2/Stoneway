import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { SidebarMessage, SidebarState } from "../../../src/webview/protocol/sidebar";
import { Difficulty, difficultyLabels } from "../../components/difficultyBadge";
import { ActionMenu, Frame } from "../../components/frame";
import { Icon } from "../../components/icons";
import { problemDescription } from "../../components/problemDescription";
import { openLink, postSidebar, useHostState } from "../../vscodeApi";
import { ProblemActions } from "./problemActions";

const solvedState = 1;
const attemptedState = 2;
const catalogPageSize = 40;
const isProblemUrl = (value: string) =>
  /^https?:\/\//i.test(value) || /\bleetcode\.(?:cn|com)\//i.test(value);

function SidebarView({ state }: { state: SidebarState }) {
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [query, setQuery] = useState(state.query);
  const [difficultyFilter, setDifficultyFilter] = useState("");
  const [tag, setTag] = useState("");
  const [company, setCompany] = useState("");
  const [status, setStatus] = useState("");
  const [limit, setLimit] = useState(catalogPageSize);
  const searchInput = useRef<HTMLInputElement>(null);
  const catalogButton = useRef<HTMLButtonElement>(null);
  const { catalog, endpoint, signedIn } = state;
  const problem = state.problem?.app === endpoint ? state.problem : undefined;
  const { items } = catalog ?? {};
  const needsCatalog = signedIn && !catalog;
  useEffect(() => {
    setQuery(state.query);
  }, [state.query]);
  useEffect(() => {
    if (needsCatalog) postSidebar({ type: "openCatalog" });
  }, [needsCatalog]);
  useEffect(() => {
    if (catalogOpen && signedIn) searchInput.current?.focus();
  }, [catalogOpen, signedIn]);

  const trimmedQuery = query.trim();
  const urlQuery = isProblemUrl(trimmedQuery);
  const { tags, companies } = useMemo(
    () => ({
      tags: [...new Set(items?.flatMap((item) => item.tags))].sort(),
      companies: [...new Set(items?.flatMap((item) => item.companies))].sort(),
    }),
    [items],
  );
  const filtered = useMemo(() => {
    const searchText = urlQuery ? "" : trimmedQuery.toLowerCase();
    return (items ?? []).filter((item) => {
      if (searchText && !`${item.id} ${item.name}`.toLowerCase().includes(searchText)) {
        return false;
      }
      if (difficultyFilter && item.difficulty !== difficultyFilter) return false;
      if (tag && !item.tags.includes(tag)) return false;
      if (company && !item.companies.includes(company)) return false;
      if (status === "solved") return item.state === solvedState;
      if (status === "attempted") return item.state === attemptedState;
      if (status === "favorite") return item.isFavorite;
      return true;
    });
  }, [items, trimmedQuery, urlQuery, difficultyFilter, tag, company, status]);

  const current = filtered.findIndex((item) => item.id === problem?.id);
  const previous = current > 0 ? filtered[current - 1] : undefined;
  const next = filtered[current + 1];
  const numberOfRandomChoices = filtered.length - (current >= 0 ? 1 : 0);
  const closeCatalog = () => {
    setCatalogOpen(false);
    catalogButton.current?.focus();
  };
  const browse = (id: string) => {
    if (catalogOpen) closeCatalog();
    if (id !== problem?.id) postSidebar({ type: "browseProblem", app: endpoint, id });
  };
  const browseRandom = () => {
    if (numberOfRandomChoices === 0) return;
    const index = Math.floor(Math.random() * numberOfRandomChoices);
    browse(filtered[current >= 0 && index >= current ? index + 1 : index].id);
  };
  const description = useMemo(
    () => (problem ? problemDescription(problem.description, problem.url) : []),
    [problem],
  );
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signedIn || state.loading || !trimmedQuery) return;
    if (urlQuery) {
      setCatalogOpen(false);
      postSidebar({ type: "search", url: trimmedQuery });
      return;
    }
    const exactMatch = filtered.find(
      (item) => item.id.toLowerCase() === trimmedQuery.toLowerCase(),
    );
    const target = exactMatch ?? (filtered.length === 1 ? filtered[0] : undefined);
    if (target) {
      browse(target.id);
      return;
    }
    setCatalogOpen(true);
  };
  return (
    <Frame surface="sidebar">
      <nav className="plan-catalog-toolbar" aria-label="题库导航">
        <button
          ref={catalogButton}
          className="plan-tool-button plan-catalog-toggle"
          type="button"
          aria-expanded={catalogOpen}
          aria-controls="plan-catalog"
          onClick={() => setCatalogOpen(!catalogOpen)}
        >
          <Icon name="list" size={15} />
          题库
        </button>
        <button
          className="plan-tool-button"
          type="button"
          aria-label="上一题"
          title="上一题"
          disabled={!previous || state.loading}
          onClick={() => previous && browse(previous.id)}
        >
          <Icon name="left" size={16} />
        </button>
        <button
          className="plan-tool-button"
          type="button"
          aria-label="下一题"
          title="下一题"
          disabled={!next || state.loading}
          onClick={() => next && browse(next.id)}
        >
          <Icon name="right" size={16} />
        </button>
        <button
          className="plan-tool-button"
          type="button"
          aria-label="随机一题"
          title="随机一题"
          disabled={!numberOfRandomChoices || state.loading}
          onClick={browseRandom}
        >
          <Icon name="shuffle" size={14} />
        </button>
        <form className="plan-search" role="search" aria-label="搜索题目" onSubmit={search}>
          <input
            ref={searchInput}
            id="problem-search"
            name="query"
            type="search"
            value={query}
            disabled={!signedIn}
            placeholder={signedIn ? "题号、题名或题目链接" : "请先登录"}
            title={signedIn ? "输入题号、题名或粘贴力扣题目链接" : "登录后可搜索题目"}
            aria-label="搜索题号、题名或题目链接"
            onChange={(event) => {
              const nextValue = event.currentTarget.value;
              setQuery(nextValue);
              setLimit(catalogPageSize);
              const nextTrimmed = nextValue.trim();
              if (nextTrimmed && !isProblemUrl(nextTrimmed) && !catalogOpen) {
                setCatalogOpen(true);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && catalogOpen) closeCatalog();
            }}
          />
          <button
            type="submit"
            disabled={!signedIn || state.loading || !trimmedQuery}
            aria-label="查找题目"
            title="查找题目"
          >
            {state.loading ? <span className="plan-spinner" /> : <Icon name="search" size={14} />}
          </button>
        </form>
      </nav>
      {catalogOpen ? (
        <section
          id="plan-catalog"
          className="plan-catalog"
          aria-label="题库"
          onKeyDown={(event) => {
            if (event.key === "Escape") closeCatalog();
          }}
        >
          {signedIn && (
            <div
              className="plan-catalog-filters"
              onChange={() => setLimit(catalogPageSize)}
            >
              <select
                aria-label="按难度筛选"
                value={difficultyFilter}
                onChange={(event) => setDifficultyFilter(event.currentTarget.value)}
              >
                <option value="">所有难度</option>
                {Object.entries(difficultyLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              <select
                aria-label="按标签筛选"
                value={tag}
                onChange={(event) => setTag(event.currentTarget.value)}
              >
                <option value="">所有标签</option>
                {tags.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
              <select
                aria-label="按公司筛选"
                value={company}
                onChange={(event) => setCompany(event.currentTarget.value)}
              >
                <option value="">所有公司</option>
                {companies.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
              <select
                aria-label="按状态筛选"
                value={status}
                onChange={(event) => setStatus(event.currentTarget.value)}
              >
                <option value="">所有状态</option>
                <option value="solved">已解答</option>
                <option value="attempted">已尝试</option>
                <option value="favorite">已收藏</option>
              </select>
            </div>
          )}
          <div className="plan-catalog-scroll">
            {!signedIn ? (
              <p className="plan-loading">
                点击侧栏标题栏的账号图标，在「登录状态」面板中粘贴 Cookie / cURL 快速登录。
              </p>
            ) : catalog?.error ? (
              <div className="plan-catalog-error" role="alert">
                <span>{catalog.error}</span>
                <button
                  className="plan-link-button"
                  onClick={() => postSidebar({ type: "openCatalog" })}
                >
                  重试
                </button>
              </div>
            ) : !catalog || catalog.loading ? (
              <p className="plan-loading" role="status">正在读取题库…</p>
            ) : catalog.items.length === 0 ? (
              <p className="plan-loading" role="status">
                题库暂无题目。{" "}
                <button
                  className="plan-link-button"
                  onClick={() => postSidebar({ type: "openCatalog" })}
                >
                  重试
                </button>
              </p>
            ) : filtered.length === 0 ? (
              <p className="plan-loading" role="status">没有符合条件的题目。</p>
            ) : (
              <>
                <ul className="plan-catalog-list" aria-label="题目列表">
                  {filtered.slice(0, limit).map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-current={item.id === problem?.id ? "true" : undefined}
                        disabled={state.loading}
                        onClick={() => browse(item.id)}
                      >
                        <span className="plan-catalog-name">{item.id}. {item.name}</span>
                        <Difficulty value={item.difficulty} />
                        <span className="plan-catalog-meta">
                          <span title="通过率">{item.passRate}</span>
                          {item.state === solvedState && <span>已解答</span>}
                          {item.state === attemptedState && <span>已尝试</span>}
                          {item.isFavorite && (
                            <span title="已收藏" aria-label="已收藏">
                              <Icon name="star" size={11} />
                            </span>
                          )}
                          {item.locked && <span>会员</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {limit < filtered.length && (
                  <button
                    type="button"
                    className="plan-catalog-more"
                    onClick={() => setLimit(limit + catalogPageSize)}
                  >
                    显示更多（{limit} / {filtered.length}）
                  </button>
                )}
              </>
            )}
          </div>
        </section>
      ) : (
        <>
          {state.error && (
            <p className="plan-error" role="alert">
              {state.error}
            </p>
          )}
          {state.loading && (
            <p className="plan-loading" role="status">
              正在读取题目…
            </p>
          )}
          {problem ? (
            <Fragment key={`${problem.app}/${problem.id}`}>
              <section className="plan-topic">
                <header className="plan-topic-heading">
                  <h1>
                    <a
                      href={problem.url}
                      className="plan-topic-title-link"
                      title="在浏览器中打开原题"
                    >
                      <span>
                        {problem.id}. {problem.name}
                      </span>
                      <Icon name="external" size={15} className="plan-external-icon" />
                    </a>
                  </h1>
                  <Difficulty value={problem.difficulty} />
                  {problem.courseLinks.map(({ classId, classTitle, bvid, startSec, chapterTitle, codePath }) => {
                    const minutes = String(Math.floor(startSec / 60)).padStart(2, "0");
                    const seconds = String(startSec % 60).padStart(2, "0");
                    return (
                      <div className="plan-course-links" key={`${classId}/${bvid}/${startSec}/${codePath}`}>
                        <a
                          className="plan-resource-chip"
                          href={`https://www.bilibili.com/video/${bvid}?t=${startSec}`}
                          title={`${classTitle} · ${chapterTitle}`}
                        >
                          <Icon name="play" size={11} className="plan-resource-chip-icon" />
                          <span>左神讲解 · {classId}</span>
                          <span className="plan-resource-chip-time">{minutes}:{seconds}</span>
                        </a>
                        <a
                          className="plan-resource-chip"
                          href={`https://github.com/algorithmzuo/algorithm-journey/blob/main/${codePath}`}
                          title="查看课件代码"
                        >
                          <Icon name="code" size={12} className="plan-resource-chip-icon" />
                          <span>课件代码</span>
                        </a>
                      </div>
                    );
                  })}
                </header>
                <div className="plan-description">{description}</div>
              </section>
              <ProblemActions
                problem={problem}
                state={state}
                catalogFavorite={items?.find((item) => item.id === problem.id)?.isFavorite}
              />
            </Fragment>
          ) : (
            !state.loading && (
              <div className="plan-empty">
                <Icon name="description" size={28} />
                <p>从题库选题，或粘贴原题链接。</p>
                <span>代码继续在原生 Java 编辑器中编写。</span>
              </div>
            )
          )}
        </>
      )}
    </Frame>
  );
}

export function Sidebar() {
  const state = useHostState<SidebarMessage>();
  return state ? <SidebarView key={state.endpoint} state={state} /> : null;
}
