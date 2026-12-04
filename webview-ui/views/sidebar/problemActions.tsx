import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import qrcode from "qrcode-generator";
import type { PracticeProblem } from "../../../src/shared";
import type { SidebarState } from "../../../src/webview/protocol/sidebar";
import { Icon } from "../../components/icons";
import { postSidebar } from "../../vscodeApi";

export function ProblemShare({ problem }: { problem: PracticeProblem }) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const open = hovered || pinned;
  const code = useMemo(() => {
    if (!open) return;
    const qr = qrcode(0, "M");
    qr.addData(problem.url);
    qr.make();
    return qr.createDataURL(4);
  }, [open, problem.url]);

  useEffect(() => {
    if (!open) return;
    const close = () => {
      setHovered(false);
      setPinned(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) {
        close();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (wrapper.current?.contains(document.activeElement)) trigger.current?.focus();
      close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const { app, id: problemId } = problem;
  return (
    <div
      ref={wrapper}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse" || event.pointerType === "pen") setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPinned(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="plan-tool-button"
        aria-label="分享题目"
        aria-expanded={open}
        aria-controls="plan-share-popover"
        onClick={() => {
          if (pinned) setHovered(false);
          setPinned(!pinned);
        }}
      >
        <Icon name="share" size={14} />
      </button>
      {code && (
        <section id="plan-share-popover" className="plan-share-popover" aria-label="分享题目">
          <div className="plan-share-actions">
            <button
              type="button"
              className="plan-tool-button"
              title="复制链接"
              aria-label="复制链接"
              onClick={() => postSidebar({ type: "copyProblemLink", app, problemId })}
            >
              <Icon name="copy" size={15} />
            </button>
            <button
              type="button"
              className="plan-tool-button"
              onClick={() => postSidebar({ type: "shareProblem", app, problemId, target: "weibo" })}
            >
              微博
            </button>
            <button
              type="button"
              className="plan-tool-button"
              onClick={() => postSidebar({ type: "shareProblem", app, problemId, target: "qq" })}
            >
              QQ
            </button>
          </div>
          <figure className="plan-share-code">
            {/* eslint-disable-next-line @next/next/no-img-element -- The bundle runs inside a VS Code Webview. */}
            <img src={code} alt="当前题目的分享二维码" />
            <figcaption>微信扫一扫分享</figcaption>
          </figure>
        </section>
      )}
    </div>
  );
}

export function ProblemActions({
  problem,
  state,
  catalogFavorite,
}: {
  problem: PracticeProblem;
  state: SidebarState;
  catalogFavorite?: boolean;
}) {
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const favoritesButton = useRef<HTMLButtonElement>(null);
  const { app, id: problemId } = problem;
  const { likes, favorites, engagementAvailable } = state;
  const needsLikes = engagementAvailable && !likes;
  const needsFavorites = engagementAvailable && favoritesOpen && !favorites;
  useEffect(() => {
    if (needsLikes) postSidebar({ type: "loadLikes", app, problemId });
  }, [app, needsLikes, problemId]);
  useEffect(() => {
    if (needsFavorites) postSidebar({ type: "loadFavorites", app, problemId });
  }, [app, needsFavorites, problemId]);

  const starred =
    favorites?.lists?.some((list) => list.containsQuestion) ?? catalogFavorite;
  const likeLabel = likes?.error
    ? "重新读取点赞状态"
    : likes?.liked ? "取消点赞" : "点赞";
  const unavailable = state.signedIn
    ? "当前站点暂不支持此操作"
    : "登录后可使用此操作";
  const loadFavorites = () => postSidebar({ type: "loadFavorites", app, problemId });
  return (
    <footer className="plan-topic-footer" aria-label="题目操作">
      <div className="plan-topic-actions">
        <button
          type="button"
          className="plan-tool-button"
          aria-label={likeLabel}
          aria-busy={likes?.loading}
          aria-pressed={likes?.liked ?? false}
          title={engagementAvailable ? likeLabel : unavailable}
          disabled={!engagementAvailable || likes?.loading}
          onClick={() =>
            postSidebar({
              type: likes?.liked === undefined ? "loadLikes" : "toggleLike",
              app,
              problemId,
            })
          }
        >
          <Icon name="like" size={14} />
          {likes?.count !== undefined && <span>{likes.count.toLocaleString()}</span>}
        </button>
        <div
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setFavoritesOpen(false);
            }
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !favoritesOpen) return;
            setFavoritesOpen(false);
            favoritesButton.current?.focus();
          }}
        >
          <button
            ref={favoritesButton}
            type="button"
            className={`plan-tool-button${starred ? " is-starred" : ""}`}
            title={engagementAvailable ? "收藏到题单" : unavailable}
            aria-label="收藏到题单"
            aria-expanded={favoritesOpen}
            aria-controls="plan-favorite-lists"
            disabled={!engagementAvailable}
            onClick={() => {
              if (!favoritesOpen && favorites) loadFavorites();
              setFavoritesOpen(!favoritesOpen);
            }}
          >
            <Icon name="star" size={15} />
          </button>
          {favoritesOpen && (
            <section
              id="plan-favorite-lists"
              className="plan-favorite-lists"
              aria-labelledby="plan-favorite-title"
            >
              <h2 id="plan-favorite-title">我的题单</h2>
              {favorites?.error && (
                <div className="plan-popover-error" role="alert">
                  <span>{favorites.error}</span>
                  <button className="plan-link-button" onClick={loadFavorites}>
                    重试
                  </button>
                </div>
              )}
              {favorites?.lists?.length ? (
                <div className="plan-favorite-options" aria-busy={favorites.loading}>
                  {favorites.lists.map((list) => (
                    <label key={list.id} className="plan-favorite-option">
                      <input
                        type="checkbox"
                        checked={list.containsQuestion}
                        aria-disabled={favorites.loading}
                        onChange={(event) => {
                          if (favorites.loading) return;
                          postSidebar({
                            type: "setFavorite",
                            app,
                            problemId,
                            listId: list.id,
                            containsQuestion: event.currentTarget.checked,
                          });
                        }}
                      />
                      <span title={list.name}>{list.name}</span>
                    </label>
                  ))}
                </div>
              ) : (
                !favorites?.error && (
                  <p className="plan-popover-status" role="status">
                    {!favorites || favorites.loading ? "正在读取题单…" : "暂无题单"}
                  </p>
                )
              )}
            </section>
          )}
        </div>
        <ProblemShare problem={problem} />
      </div>
      {likes?.error && (
        <p className="plan-action-error" role="alert">{likes.error}</p>
      )}
    </footer>
  );
}
