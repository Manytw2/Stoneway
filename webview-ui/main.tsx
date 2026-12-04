import { createRoot } from "react-dom/client";
import { Account } from "./views/account/accountView";
import { Results } from "./views/results/resultsView";
import { Sidebar } from "./views/sidebar/sidebarView";

const container = document.getElementById("root");
const surface = document.body.dataset.surface;
if (container) {
  const Component = surface === "sidebar" ? Sidebar : surface === "account" ? Account : Results;
  createRoot(container).render(<Component />);
}
