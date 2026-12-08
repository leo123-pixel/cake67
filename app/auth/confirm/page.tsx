import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SubmitButton } from "@/components/admin/submit-button";
import { Logo } from "@/components/site/logo";
import { isAuthLinkType } from "@/lib/auth-links";
import { confirmLink } from "./actions";

export const metadata: Metadata = {
  title: "Acessar o painel",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = { searchParams: Promise<{ token_hash?: string; type?: string; next?: string }> };

// One-time links from the admin panel (AD-007): /auth/confirm?token_hash&type&next.
// Opening the link only shows this page; the token is used when the button is
// pressed (confirmLink), because chat apps open links to build a preview.
export default async function ConfirmPage({ searchParams }: Props) {
  const { token_hash: tokenHash, type, next } = await searchParams;
  if (!tokenHash || !isAuthLinkType(type)) redirect("/admin/login?erro=link");

  const invite = type === "invite";

  return (
    <div className="min-h-dvh bg-linen text-cocoa">
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-4 py-12">
        <div className="text-olive">
          <Logo />
        </div>
        <div className="space-y-2">
          <h1 className="text-3xl text-olive">{invite ? "Bem-vindo ao painel" : "Nova senha"}</h1>
          <p className="text-sm text-cocoa-soft">
            {invite
              ? "Toque no botão para criar sua senha de acesso ao painel da Cake 67."
              : "Toque no botão para definir uma nova senha de acesso ao painel."}
          </p>
        </div>
        <form action={confirmLink} className="space-y-5">
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="type" value={type} />
          <input type="hidden" name="next" value={next ?? ""} />
          <SubmitButton pendingText="Abrindo…" className="btn btn-primary w-full">
            {invite ? "Criar minha senha" : "Definir nova senha"}
          </SubmitButton>
        </form>
      </main>
    </div>
  );
}
