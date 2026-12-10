import { EntryScreen } from "../../../../lectures/EntryScreen";

export default async function Invitation({
  params,
  searchParams,
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<{ from?: string | string[]; lang?: string | string[] }>;
}) {
  const [{ roomId }, { from, lang }] = await Promise.all([params, searchParams]);
  return (
    <EntryScreen
      key={roomId}
      roomId={roomId}
      fromTeaching={from === "teacher"}
      initialLanguage={lang === "ru" || lang === "en" ? lang : undefined}
    />
  );
}
