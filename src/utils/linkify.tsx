import React from "react";
import { open } from "@tauri-apps/plugin-shell";

// URL regex pattern
const URL_REGEX = /(https?:\/\/[^\s<>"]+)/gi;

/**
 * Convert plain text URLs into clickable links
 * Uses Tauri's shell plugin to open links in the default browser
 */
export function linkifyText(text: string): React.ReactElement[] {
  const parts: React.ReactElement[] = [];
  let lastIndex = 0;
  let match;

  // Reset regex lastIndex
  URL_REGEX.lastIndex = 0;

  while ((match = URL_REGEX.exec(text)) !== null) {
    const url = match[0];
    const index = match.index;

    // Add text before the URL
    if (index > lastIndex) {
      parts.push(
        <span key={`text-${lastIndex}`}>{text.substring(lastIndex, index)}</span>
      );
    }

    // Add the clickable link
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

  // Add remaining text after the last URL
  if (lastIndex < text.length) {
    parts.push(
      <span key={`text-${lastIndex}`}>{text.substring(lastIndex)}</span>
    );
  }

  // If no URLs were found, return the original text
  if (parts.length === 0) {
    return [<span key="text-0">{text}</span>];
  }

  return parts;
}

/**
 * Enhanced markdown renderer that also linkifies plain URLs
 * Handles both markdown-style links [text](url) and plain URLs
 * Uses href="#" to prevent navigation and relies on click handler
 */
export function renderMarkdownWithLinks(text: string): string {
  // First, linkify plain URLs (but not ones already in markdown format)
  let html = text.replace(URL_REGEX, (url) => {
    // Check if this URL is part of a markdown link [text](url)
    const markdownLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s<>"]+)\)/g;
    if (markdownLinkRegex.test(text)) {
      return url; // Don't linkify URLs that are part of markdown links
    }
    return `<a href="#" class="text-accent hover:text-accent-hover underline cursor-pointer linkified-url" data-url="${url}" onclick="event.preventDefault(); return false;">${url}</a>`;
  });

  // Then process markdown
  // Replace **bold** with <strong>
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  // Replace *italic* with <em>
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
  // Replace line breaks with <br>
  html = html.replace(/\n/g, '<br>');
  // Replace [link](url) with <a> - use href="#" to prevent navigation
  html = html.replace(/\[(.+?)\]\((.+?)\)/g, '<a href="#" class="text-accent hover:text-accent-hover underline cursor-pointer linkified-url" data-url="$2" onclick="event.preventDefault(); return false;">$1</a>');

  return html;
}
