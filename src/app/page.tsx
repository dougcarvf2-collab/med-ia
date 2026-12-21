import { redirect } from "next/navigation";

// A página institucional entra em etapa própria. Por ora: quem chega vai ao painel (ou ao login).
export default function Home() {
  redirect("/painel");
}
