import React from "react";
import { open } from "@tauri-apps/plugin-shell";

const URL_REGEX = /(https?:\/\/[^\s<>"]+)/gi;
const MARKDOWN_TOKEN_REGEX = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*(.+?)\*\*|\*(.+?)\*|(https?:\/\/[^\s<>"]+)/g;

function appendTextWithBreaks(parts: React.ReactNode[], text: string, key: string) {
  text.split("\n").forEach((line, index) => {
    if (index > 0) {
      parts.push(<br key={`${key}-break-${index}`} />);
    }
    if (line) {
      parts.push(line);
    }
  });
}

function createMarkdownLink(label: string, url: string, key: string) {
  return (
    <a
      key={key}
      href="#"
      className="text-accent hover:text-accent-hover underline cursor-pointer linkified-url"
      data-url={url}
      title={`Open: ${url}`}
    >
      {label}
    </a>
  );
}

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const tokenRegex = new RegExp(MARKDOWN_TOKEN_REGEX.source, "g");

  while ((match = tokenRegex.exec(text)) !== null) {
    appendTextWithBreaks(parts, text.slice(lastIndex, match.index), `${keyPrefix}-${lastIndex}`);

    if (match[1] && match[2]) {
      parts.push(createMarkdownLink(match[1], match[2], `${keyPrefix}-link-${match.index}`));
    } else if (match[3]) {
      parts.push(
        <strong key={`${keyPrefix}-bold-${match.index}`}>
          {renderInlineMarkdown(match[3], `${keyPrefix}-bold-${match.index}`)}
        </strong>,
      );
    } else if (match[4]) {
      parts.push(
        <em key={`${keyPrefix}-italic-${match.index}`}>
          {renderInlineMarkdown(match[4], `${keyPrefix}-italic-${match.index}`)}
        </em>,
      );
    } else if (match[5]) {
      parts.push(createMarkdownLink(match[5], match[5], `${keyPrefix}-url-${match.index}`));
    }

    lastIndex = match.index + match[0].length;
  }

  appendTextWithBreaks(parts, text.slice(lastIndex), `${keyPrefix}-${lastIndex}`);
  return parts;
}

/** Render plain-text URLs as links that open in the default browser. */
export function linkifyText(text: string): React.ReactElement[] {
  const parts: React.ReactElement[] = [];
  let lastIndex = 0;
  let match;

  // Reset regex lastIndex
  URL_REGEX.lastIndex = 0;

  while ((match = URL_REGEX.exec(text)) !== null) {
    const url = match[0];
    const index = match.index;

    if (index > lastIndex) {
      parts.push(
        <span key={`text-${lastIndex}`}>{text.substring(lastIndex, index)}</span>
      );
    }

    parts.push(
      <a
        key={`link-${index}`}
        href="#"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation(); // Prevent triggering parent click handlers
          open(url).catch((err) => console.error("Failed to open URL:", err));
        }}
        className="text-accent hover:text-accent-hover underline cursor-pointer"
        title={`Open: ${url}`}
      >
        {url}
      </a>
    );

    lastIndex = index + url.length;
  }

  if (lastIndex < text.length) {
    parts.push(
      <span key={`text-${lastIndex}`}>{text.substring(lastIndex)}</span>
    );
  }

  if (parts.length === 0) {
    return [<span key="text-0">{text}</span>];
  }

  return parts;
}

/** Render supported markdown and URLs as React nodes so source text stays inert. */
export function renderMarkdownWithLinks(text: string): React.ReactNode[] {
  return renderInlineMarkdown(text, "markdown");
}
