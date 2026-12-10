/* eslint-disable @next/next/no-img-element -- URLs are served by the authorization-aware News endpoint. */
import Markdown from "react-markdown";
import type { Attachment, Locale } from "../../admin/src/contracts";
import { externalLink, mediaFromReference } from "../../admin/src/contracts";

export function Media({ attachment, locale, caption }: { attachment: Attachment; locale: Locale; caption?: string }) {
  const label = attachment.altText || caption || attachment.displayName;
  if (attachment.mediaType.startsWith("image/")) {
    return <img src={attachment.url} alt={label} loading="lazy" decoding="async" />;
  }
  if (attachment.mediaType.startsWith("video/")) {
    return <figure className="media-video">
      <video src={attachment.url} controls preload="metadata" playsInline aria-label={label} />
      <figcaption>{label} · <a href={attachment.url} download={attachment.displayName}>{locale === "ru" ? "Скачать видео" : "Download video"}</a></figcaption>
    </figure>;
  }
  return <a className="file-link" href={attachment.url}>{label} <small>PDF</small></a>;
}

export function NewsMarkdown({ body, attachments, locale }: { body: string; attachments: Attachment[]; locale: Locale }) {
  return <div className="news-markdown">
    <Markdown
      allowedElements={["p", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "em", "blockquote", "ul", "ol", "li", "hr", "a", "img", "code", "pre", "br"]}
      skipHtml
      urlTransform={value => {
        const attachment = mediaFromReference(value, attachments);
        return attachment ? value : externalLink(value) ?? "";
      }}
      components={{
        a: ({ href, children }) => {
          const attachment = mediaFromReference(href ?? "", attachments);
          if (attachment) return <Media attachment={attachment} locale={locale} caption={typeof children === "string" ? children : undefined} />;
          const link = externalLink(href ?? "");
          return link ? <a href={link} rel="noreferrer">{children}</a> : <>{children}</>;
        },
        img: ({ src, alt }) => {
          const attachment = mediaFromReference(typeof src === "string" ? src : "", attachments);
          return attachment?.mediaType.startsWith("image/") ? <Media attachment={attachment} locale={locale} caption={alt} /> : null;
        },
        p: ({ node, children }) => {
          // A video is rendered as block content, even when Markdown parses its link inside a paragraph.
          const hasVideo = node?.children.some(child => child.type === "element" && child.tagName === "a" &&
            mediaFromReference(String(child.properties.href ?? ""), attachments)?.mediaType.startsWith("video/"));
          return hasVideo ? <div className="markdown-block">{children}</div> : <p>{children}</p>;
        },
      }}
    >{body}</Markdown>
  </div>;
}
