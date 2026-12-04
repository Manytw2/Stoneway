import { useState, type FormEvent } from "react";
import type { AccountMessage, AccountState } from "../../../src/webview/protocol/account";
import { ActionMenu, Frame } from "../../components/frame";
import { Icon } from "../../components/icons";
import { postAccount, useHostState } from "../../vscodeApi";
import { ProfileCalendar } from "./profileCalendar";
import { ProfileProgress, profileNumbers } from "./profileProgress";

function ProfileIdentity({ state }: { state: AccountState }) {
  const { profile, profileUrl, user } = state;
  const name = profile?.displayName || user;
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const avatarUrl = profile?.avatarUrl;
  const showAvatar = Boolean(avatarUrl) && failedAvatarUrl !== avatarUrl;
  return (
    <div className="plan-profile-identity">
      {name && (
        <span className="plan-profile-avatar" aria-hidden="true">
          {showAvatar ? (
            // eslint-disable-next-line @next/next/no-img-element -- The bundle runs inside a VS Code Webview.
            <img key={avatarUrl} src={avatarUrl} alt="" referrerPolicy="no-referrer"
              onError={() => setFailedAvatarUrl(avatarUrl ?? null)} />
          ) : (
            Array.from(name)[0]?.toUpperCase()
          )}
        </span>
      )}
      <div className="plan-profile-identity-copy">
        {profileUrl ? (
          <a
            className="plan-profile-name-link"
            href={profileUrl}
            title="打开个人主页"
          >
            <strong>{name ?? "力扣账号"}</strong>
            <Icon name="external" size={13} className="plan-profile-external-icon" />
          </a>
        ) : (
          <strong>{name ?? "力扣账号"}</strong>
        )}
        {profile?.displayName && user && profile.displayName !== user && <p>@{user}</p>}
        {state.endpoint === "leetcode" && <p>LeetCode 国际站</p>}
      </div>
      <ActionMenu id="plan-account-menu" label="账号操作" disabled={Boolean(state.busy)}
        icon={<Icon name="logOut" size={18} />} actions={[
          { label: "切换站点", run: () => postAccount({ type: "command", command: "endpoint" }) },
          { label: "退出登录", run: () => postAccount({ type: "command", command: "signout" }) },
        ]} />
    </div>
  );
}

function ChinaProfile({ state }: { state: AccountState }) {
  const { profile, profileLoading } = state;
  const stats = [
    { label: "全站排名", value: profile?.ranking },
    { label: "关注", value: profile?.following },
    { label: "关注者", value: profile?.followers },
  ];
  const { progress, submission } = profile ?? {};

  return (
    <div className="plan-profile-area">
      {profileLoading && (
        <p className="plan-profile-note" role="status">正在读取个人资料和刷题数据…</p>
      )}
      <section className="plan-profile-section plan-profile-summary" aria-labelledby="plan-profile-heading">
        <h2 id="plan-profile-heading">个人资料</h2>
        <ProfileIdentity state={state} />
        {stats.some(({ value }) => value !== undefined) ? (
          <dl className="plan-profile-stats">
            {stats.map(({ label, value }) => value !== undefined && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{profileNumbers.format(value)}</dd>
              </div>
            ))}
          </dl>
        ) : !profileLoading && <p className="plan-profile-note">排名和关注数据暂不可用。</p>}
      </section>

      <section className="plan-profile-section" aria-labelledby="plan-progress-heading">
        <h2 id="plan-progress-heading">刷题进度</h2>
        {progress || submission ? (
          <ProfileProgress progress={progress} submission={submission} />
        ) : !profileLoading && <p className="plan-profile-note">刷题进度暂不可用。</p>}
      </section>

      <ProfileCalendar calendar={state.calendar} />
    </div>
  );
}

function AccountSignIn({ state }: { state: AccountState }) {
  const [drafts, setDrafts] = useState({ LEETCODE_SESSION: "", csrftoken: "", request: "" });
  const [field, setField] = useState<keyof typeof drafts>("LEETCODE_SESSION");
  const { endpoint, busy, error } = state;
  const fullRequest = field === "request";
  const session = drafts.LEETCODE_SESSION.trim();
  const csrf = drafts.csrftoken.trim();
  const invalidValue = !fullRequest && [session, csrf].some((value) => /[;\r\n]/.test(value));
  const canSubmit = fullRequest ? Boolean(drafts.request.trim()) : Boolean(session && csrf && !invalidValue);
  const signInError = invalidValue ? "请分别粘贴两个 Cookie 的 Value。要粘贴整段内容，请选择「完整 Cookie / cURL」。" : error;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy && canSubmit) {
      const input = fullRequest ? drafts.request : `LEETCODE_SESSION=${session}; csrftoken=${csrf}`;
      postAccount({ type: "signInWithCookie", endpoint, input });
    }
  }

  return (
    <div className="plan-account-signin">
      <div className="plan-account-site">
        <p>{endpoint === "leetcode.cn" ? "力扣中国" : "LeetCode 国际站"} · 未登录</p>
        <div className="plan-account-actions">
          <button type="button" disabled={Boolean(busy)}
            onClick={() => postAccount({ type: "command", command: "endpoint" })}>
            切换站点
          </button>
        </div>
      </div>
      <ol className="plan-account-steps">
        <li>
          <h2>登录力扣网页</h2>
          <div className="plan-account-actions">
            <button type="button" disabled={Boolean(busy)}
              onClick={() => postAccount({ type: "openLoginPage", endpoint })}>
              打开力扣网页登录
            </button>
          </div>
        </li>
        <li>
          <h2>复制登录 Cookie</h2>
          <ul>
            <li>在已登录的力扣网页按 <kbd>F12</kbd>（Mac 按 <kbd>⌥⌘I</kbd>）打开开发者工具。</li>
            <li>在 <strong>Application（应用）→ Storage（存储）→ Cookies</strong> 中选择当前力扣站点。</li>
            <li>在 <strong>Filter（筛选）</strong> 中依次搜索 <code>LEETCODE_SESSION</code> 和 <code>csrftoken</code>，选中对应行并复制完整的 <strong>Value（值）</strong>。</li>
          </ul>
        </li>
        <li>
          <form onSubmit={submit}>
            <h2>选择字段并粘贴</h2>
            {!fullRequest && <p id="plan-account-cookie-help" className="plan-profile-note">两个字段都填好后即可登录。</p>}
            <div className="plan-account-cookie-fields">
              <div>
                <label htmlFor="plan-account-cookie-field">要填写的字段</label>
                <select id="plan-account-cookie-field" value={field} disabled={Boolean(busy)}
                  onChange={(event) => setField(event.currentTarget.value as keyof typeof drafts)}>
                  <option value="LEETCODE_SESSION">LEETCODE_SESSION{session && "（已填）"}</option>
                  <option value="csrftoken">csrftoken{csrf && "（已填）"}</option>
                  <option value="request">完整 Cookie / cURL</option>
                </select>
              </div>
              <div>
                <label htmlFor="plan-account-cookie">{fullRequest ? "Cookie / cURL" : `${field} 的值`}</label>
                <textarea
                  id="plan-account-cookie"
                  aria-describedby={fullRequest ? undefined : "plan-account-cookie-help"}
                  rows={fullRequest ? 6 : 3}
                  placeholder={fullRequest ? "粘贴完整 Cookie 或 cURL 命令" : "粘贴完整的 Value"}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  disabled={Boolean(busy)}
                  value={drafts[field]}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setDrafts((previous) => ({ ...previous, [field]: value }));
                  }}
                />
              </div>
            </div>
            <div className="plan-account-actions">
              <button type="submit" className="primary" disabled={Boolean(busy) || !canSubmit}>
                登录
              </button>
            </div>
            {busy === "signInWithCookie" && <p className="plan-loading" role="status">正在验证登录会话…</p>}
            {signInError && <p className="plan-error" role="alert">{signInError}</p>}
          </form>
        </li>
      </ol>
    </div>
  );
}

export function Account() {
  const state = useHostState<AccountMessage>();
  return (
    <Frame surface="account">
      {state?.busy === "command" && <p className="plan-loading" role="status">正在处理…</p>}
      {state?.signedIn && state.error && <p className="plan-error" role="alert">{state.error}</p>}
      {!state || state.loading ? (
        <p className="plan-loading" role="status">正在读取登录状态…</p>
      ) : state.signedIn ? (
        state.endpoint === "leetcode.cn" ? <ChinaProfile key={state.user} state={state} />
          : <div className="plan-profile-area"><ProfileIdentity key={state.user} state={state} /></div>
      ) : <AccountSignIn key={state.endpoint} state={state} />}
    </Frame>
  );
}
