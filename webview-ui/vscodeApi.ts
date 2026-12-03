import { useEffect, useState, type MouseEvent } from "react";
import type { AccountAction, AccountMessage } from "../src/webview/protocol/account";
import type { ResultsAction, ResultsMessage } from "../src/webview/protocol/results";
import type { SidebarAction, SidebarMessage } from "../src/webview/protocol/sidebar";

declare function acquireVsCodeApi(): {
  postMessage: (message: SidebarAction | AccountAction | ResultsAction) => void;
};

const vscode = acquireVsCodeApi();
export const postSidebar = (action: SidebarAction) => vscode.postMessage(action);
export const postAccount = (action: AccountAction) => vscode.postMessage(action);
export const postResults = (action: ResultsAction) => vscode.postMessage(action);

export type HostMessage = SidebarMessage | AccountMessage | ResultsMessage;

export function useHostState<T extends HostMessage>() {
  const [state, setState] = useState<T["state"]>();
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      const message = event.data as T | undefined;
      if (message?.type === "state" && message.state) setState(message.state);
    };
    window.addEventListener("message", receive);
    vscode.postMessage({ type: "ready" });
    return () => window.removeEventListener("message", receive);
  }, []);
  return state;
}

export function openLink(event: MouseEvent) {
  if (!(event.target instanceof Element)) return;
  const anchor = event.target.closest("a[href]");
  if (!anchor) return;
  event.preventDefault();
  const url = anchor.getAttribute("href");
  if (url) vscode.postMessage({ type: "openExternal", url });
}
