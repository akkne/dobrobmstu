"use client";

import { Image } from "@tiptap/extension-image";
import { Markdown } from "@tiptap/markdown";
import { EditorContent, ReactNodeViewRenderer, NodeViewWrapper, useEditor, useEditorState, type NodeViewProps } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { createContext, useContext, useState, type ReactNode, type RefObject } from "react";
import { externalLink, mediaFromReference, type Attachment } from "./contracts";
import type { AdminCopy } from "./copy";

const Images = createContext<Attachment[]>([]);

function InlineImage({ node }: NodeViewProps) {
  const attachment = mediaFromReference(String(node.attrs.src), useContext(Images));
  return <NodeViewWrapper className="editor-image">
    {attachment?.mediaType.startsWith("image/") ? <img src={attachment.url} alt={node.attrs.alt || attachment.altText || attachment.displayName} /> : null}
  </NodeViewWrapper>;
}

const LocalImage = Image.extend({
  addNodeView() { return ReactNodeViewRenderer(InlineImage); },
});

const extensions = [
  StarterKit.configure({
    link: {
      openOnClick: false,
      autolink: false,
      linkOnPaste: false,
      protocols: ["attachment"],
      isAllowedUri: url => Boolean(externalLink(url) || /^attachment:[0-9a-f-]{36}$/i.test(url)),
    },
  }),
  Markdown.configure({ markedOptions: { gfm: false } }),
  LocalImage,
];

function Toggle({ children, label, active, onClick, disabled }: {
  children: ReactNode; label: string; active?: boolean; onClick: () => void; disabled?: boolean;
}) {
  return <button type="button" aria-label={label} title={label} aria-pressed={active} disabled={disabled}
    onMouseDown={event => event.preventDefault()} onClick={onClick}>{children}</button>;
}

export type InsertMedia = (attachment: Attachment) => void;

export function VisualEditor({ body, attachments, text, disabled, update, inserter }: {
  body: string; attachments: Attachment[]; text: AdminCopy; disabled: boolean; update: (body: string) => void;
  inserter: RefObject<InsertMedia | null>;
}) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");
  const [badLink, setBadLink] = useState(false);
  // Source edits and explicit server reloads remount this editor with the new Markdown.
  const [initialBody] = useState(body);
  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content: initialBody,
    contentType: "markdown",
    editorProps: { attributes: { class: "editor-content", role: "textbox", "aria-label": text.body, "aria-multiline": "true" } },
    onUpdate: ({ editor }) => update(editor.getMarkdown()),
  });

  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold"),
      italic: editor?.isActive("italic"),
      blockquote: editor?.isActive("blockquote"),
      bullets: editor?.isActive("bulletList"),
      ordered: editor?.isActive("orderedList"),
      heading: editor?.isActive("heading", { level: 2 }),
      undo: editor?.can().undo(),
      redo: editor?.can().redo(),
    }),
  });

  function insert(attachment: Attachment) {
    if (!editor || disabled) return;
    const label = attachment.altText || attachment.displayName;
    const src = "attachment:" + attachment.id;
    if (attachment.mediaType.startsWith("image/")) {
      editor.chain().focus().setImage({ src, alt: label }).run();
    } else {
      editor.chain().focus().insertContent([
        { type: "paragraph", content: [{ type: "text", text: label, marks: [{ type: "link", attrs: { href: src } }] }] },
        { type: "paragraph" },
      ]).run();
    }
  }

  return <Images.Provider value={attachments}>
    <div className="editor-surface" inert={disabled} ref={element => { inserter.current = element ? insert : null; }}>
      <div className="toolbar" role="group" aria-label={text.visual}>
        <Toggle label={text.paragraph} onClick={() => editor?.chain().focus().setParagraph().run()}>¶</Toggle>
        <Toggle label={text.heading} active={state?.heading} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>H2</Toggle>
        <Toggle label={text.bold} active={state?.bold} onClick={() => editor?.chain().focus().toggleBold().run()}><strong>B</strong></Toggle>
        <Toggle label={text.italic} active={state?.italic} onClick={() => editor?.chain().focus().toggleItalic().run()}><em>I</em></Toggle>
        <Toggle label={text.quote} active={state?.blockquote} onClick={() => editor?.chain().focus().toggleBlockquote().run()}>❝</Toggle>
        <Toggle label={text.bullet} active={state?.bullets} onClick={() => editor?.chain().focus().toggleBulletList().run()}>• ☰</Toggle>
        <Toggle label={text.numbered} active={state?.ordered} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>1. ☰</Toggle>
        <Toggle label={text.rule} onClick={() => editor?.chain().focus().setHorizontalRule().run()}>—</Toggle>
        <Toggle label={text.link} active={linkOpen} onClick={() => { setLink(editor?.getAttributes("link").href ?? ""); setBadLink(false); setLinkOpen(!linkOpen); }}>{text.link}</Toggle>
        <Toggle label={text.undo} disabled={!state?.undo} onClick={() => editor?.chain().focus().undo().run()}>↶</Toggle>
        <Toggle label={text.redo} disabled={!state?.redo} onClick={() => editor?.chain().focus().redo().run()}>↷</Toggle>
      </div>
      {linkOpen && <div className="link-form">
        <label>{text.linkUrl}<input type="url" value={link} onChange={event => setLink(event.target.value)} /></label>
        <button type="button" onClick={() => {
          const href = externalLink(link.trim());
          if (!href) { setBadLink(true); return; }
          if (editor?.state.selection.empty) editor.chain().focus().insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }).run();
          else editor?.chain().focus().setLink({ href }).run();
          setLinkOpen(false);
        }}>{text.addLink}</button>
        <button type="button" onClick={() => setLinkOpen(false)}>{text.cancel}</button>
        {badLink && <p className="error" role="alert">{text.invalidLink}</p>}
      </div>}
      <EditorContent editor={editor} />
    </div>
  </Images.Provider>;
}
