import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

export default async function LandingPage(): Promise<never> {
  await connection();
  const origin = URL.parse(process.env.NEWS_PORTAL_ORIGIN ?? "");
  if (!origin || !["http:", "https:"].includes(origin.protocol) || origin.username || origin.password) {
    notFound();
  }
  redirect(new URL("/landing", origin).href);
}
