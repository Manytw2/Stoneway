import { createElement, type ReactNode } from "react";

const allowedTags = new Set([
  "p",
  "div",
  "span",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "sub",
  "sup",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "pre",
  "code",
  "blockquote",
  "br",
  "hr",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "img",
  "a",
  "details",
  "summary",
]);
const discardedTags = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "option",
  "svg",
  "math",
  "link",
  "meta",
  "base",
  "template",
]);

function httpsUrl(raw: string | null, baseUrl: string): string | undefined {
  if (!raw) return undefined;
  try {
    const url = new URL(raw, baseUrl);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

// Copy only inert topic content to React. Source HTML, attributes and handlers
// are never inserted into the live document with innerHTML.
export function problemDescription(
  source: string,
  baseUrl: string,
): ReactNode[] {
  const parsed = new DOMParser().parseFromString(source, "text/html");
  const convert = (node: Node, key: string): ReactNode => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (!(node instanceof Element)) return null;
    const tag = node.tagName.toLowerCase();
    if (discardedTags.has(tag)) return null;
    const children = Array.from(node.childNodes, (child, index) =>
      convert(child, `${key}.${index}`),
    );
    if (!allowedTags.has(tag)) return children;
    const props: Record<string, string | number> = { key };
    const title = node.getAttribute("title");
    if (title) props.title = title;
    if (tag === "a") {
      const href = httpsUrl(node.getAttribute("href"), baseUrl);
      if (href) props.href = href;
      props.rel = "noopener noreferrer";
      props.target = "_blank";
    }
    if (tag === "img") {
      const src = httpsUrl(node.getAttribute("src"), baseUrl);
      if (!src) return null;
      return createElement("img", {
        ...props,
        src,
        alt: node.getAttribute("alt") ?? "",
        loading: "lazy",
      });
    }
    if (tag === "td" || tag === "th") {
      for (const [attribute, property] of [
        ["colspan", "colSpan"],
        ["rowspan", "rowSpan"],
      ]) {
        const value = Number(node.getAttribute(attribute));
        if (Number.isInteger(value) && value > 0 && value <= 100)
          props[property] = value;
      }
    }
    if (tag === "br" || tag === "hr") return createElement(tag, props);
    return createElement(tag, props, ...children);
  };
  return Array.from(parsed.body.childNodes, (node, index) =>
    convert(node, String(index)),
  );
}
