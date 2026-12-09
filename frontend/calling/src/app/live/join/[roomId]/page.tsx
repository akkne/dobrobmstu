import { EntryScreen } from "../../../../lectures/EntryScreen";

export default async function Invitation({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  return <EntryScreen key={roomId} roomId={roomId} />;
}
