export function SkipLink({ locale }: { locale: "ru" | "en" }): React.JSX.Element {
  return <a className="skip" href="#main">{locale === "ru" ? "Перейти к содержимому" : "Skip to content"}</a>;
}
