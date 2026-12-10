import { connection } from "next/server";
import { AdminEntry } from "@/components/admin/AdminEntry";

export default async function AdminPage() {
  await connection();
  const address = process.env.PORTAL_NEWS_EDITOR_URL;
  const url = address ? URL.parse(address) : null;
  const editor = url && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url.href : undefined;
  return <AdminEntry newsEditorUrl={editor} />;
}
