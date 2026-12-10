import type { Locale } from "./contracts";

const ru = {
  admin: "Управление порталом", news: "Новости", create: "Создать новость", edit: "Редактировать", all: "Все статусы",
  draft: "Черновик", published: "Опубликовано", publishedOn: "Опубликовано", updated: "Изменено", loading: "Загрузка…",
  empty: "Здесь пока нет публикаций.", denied: "Для управления новостями нужна роль администратора.",
  signIn: "Войти", signOut: "Выйти", expired: "Войдите, чтобы управлять новостями.", unavailable: "Сервис недоступен. Повторите попытку.",
  back: "К списку", retry: "Повторить", more: "Загрузить ещё", title: "Заголовок", body: "Текст публикации",
  titleRequired: "Введите заголовок.", preparation: "Сохраните черновик, чтобы добавить файлы.",
  saveDraft: "Сохранить черновик", save: "Сохранить изменения", publish: "Опубликовать", unpublish: "Снять с публикации",
  preview: "Предпросмотр", visual: "Визуальный редактор", source: "Markdown", remove: "Удалить", cancel: "Отменить",
  removeNews: "Удалить публикацию «{name}»?", removeMedia: "Удалить вложение «{name}»?",
  leave: "В редакторе есть несохранённые изменения. Выйти?", saved: "Изменения сохранены.",
  donePublished: "Публикация открыта читателям.", doneUnpublished: "Публикация снята.", doneRemoved: "Публикация удалена.",
  changed: "Другой редактор изменил публикацию. Перечитайте версию с сервера. Ваш текст сохранён в форме.",
  loadLatest: "Перечитать", serverCopy: "Версия на сервере", useServer: "Заменить мои правки",
  keepMine: "Продолжить с моим текстом", keepHint: "Заголовок и текст останутся в форме. Вложения и статус обновятся с сервера.",
  attachments: "Вложения", chooseFiles: "Загрузить файлы", insert: "Вставить в текст", attachmentAlt: "Alt-текст или описание",
  cover: "Обложка", setCover: "Назначить обложкой", clearCover: "Снять обложку", up: "Выше", down: "Ниже",
  saveMedia: "Сохранить порядок и описания", discardMedia: "Сбросить изменения вложений",
  inUse: "Сначала удалите ссылку на вложение из текста и сохраните публикацию.",
  uploading: "Загрузка", queued: "Ожидает загрузки", uploaded: "Загружено", canceled: "Загрузка отменена.",
  mediaSaved: "Вложения сохранены.", refresh: "Обновить список", noTitle: "Без заголовка",
  paragraph: "Абзац", heading: "Заголовок", bold: "Полужирный", italic: "Курсив", quote: "Цитата",
  bullet: "Список", numbered: "Нумерованный список", rule: "Разделитель", undo: "Отменить правку", redo: "Повторить правку",
  link: "Ссылка", linkUrl: "Адрес ссылки", addLink: "Добавить", invalidLink: "Допустимы ссылки HTTP, HTTPS и mailto.",
  formats: "JPEG, PNG, GIF, WebP, PDF, MP4 и WebM. Загрузки идут по очереди.",
};

const en: typeof ru = {
  admin: "Portal administration", news: "News", create: "Create news", edit: "Edit", all: "All statuses",
  draft: "Draft", published: "Published", publishedOn: "Published", updated: "Updated", loading: "Loading…",
  empty: "There are no publications yet.", denied: "You need an administrator account to manage news.",
  signIn: "Sign in", signOut: "Sign out", expired: "Sign in to manage news.", unavailable: "The service is unavailable. Try again.",
  back: "Back to news", retry: "Retry", more: "Load more", title: "Title", body: "Publication text",
  titleRequired: "Enter a title.", preparation: "Save a draft to add files.",
  saveDraft: "Save draft", save: "Save changes", publish: "Publish", unpublish: "Unpublish",
  preview: "Preview", visual: "Visual editor", source: "Markdown", remove: "Delete", cancel: "Cancel",
  removeNews: "Delete “{name}”?", removeMedia: "Delete “{name}”?",
  leave: "You have unsaved changes. Leave the editor?", saved: "Changes saved.",
  donePublished: "The publication is visible to readers.", doneUnpublished: "Publication unpublished.", doneRemoved: "Publication deleted.",
  changed: "Another editor updated this publication. Load the server version. Your text is still in the form.",
  loadLatest: "Load latest version", serverCopy: "Server version", useServer: "Replace my edits",
  keepMine: "Keep my text", keepHint: "Your title and text will stay in the form. Attachments and status will update from the server.",
  attachments: "Attachments", chooseFiles: "Upload files", insert: "Insert in text", attachmentAlt: "Alt text or description",
  cover: "Cover", setCover: "Set as cover", clearCover: "Clear cover", up: "Move up", down: "Move down",
  saveMedia: "Save order and descriptions", discardMedia: "Discard attachment edits",
  inUse: "Remove the attachment link from the text and save the publication first.",
  uploading: "Uploading", queued: "Queued", uploaded: "Uploaded", canceled: "Upload canceled.",
  mediaSaved: "Attachments saved.", refresh: "Refresh list", noTitle: "Untitled",
  paragraph: "Paragraph", heading: "Heading", bold: "Bold", italic: "Italic", quote: "Quote",
  bullet: "Bullet list", numbered: "Numbered list", rule: "Divider", undo: "Undo", redo: "Redo",
  link: "Link", linkUrl: "Link address", addLink: "Add", invalidLink: "Use an HTTP, HTTPS or mailto link.",
  formats: "JPEG, PNG, GIF, WebP, PDF, MP4 and WebM. Files upload one at a time.",
};

export const copy = { ru, en };
export type AdminCopy = typeof ru;

export function date(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
