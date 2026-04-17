import { acceptInvitationAction } from "./actions";

type InvitePageProps = {
  searchParams?: Promise<{
    token?: string;
    error?: string;
  }>;
};

export default async function InvitePage({ searchParams }: InvitePageProps) {
  const resolvedSearchParams = await searchParams;
  const token = resolvedSearchParams?.token;
  const error = resolvedSearchParams?.error;
  const errorMessage =
    error === "missing_password"
      ? "Enter a password before activating this invitation."
      : error === "invalid_or_used"
        ? "This invitation link is invalid, expired, or has already been used."
        : error === "missing_fields"
          ? "This invitation request was missing required information."
          : null;

  return (
    <main className="shell">
      <section className="panel authPanel">
        <p className="eyebrow">Account Invite</p>
        <h1>Set your password and activate access</h1>
        <p className="lede">
          Internal users now enter through invitation links instead of shared bootstrap credentials.
        </p>
        {errorMessage ? <p className="errorCopy">{errorMessage}</p> : null}
        {token ? (
          <form action={acceptInvitationAction} className="form">
            <input type="hidden" name="token" value={token} />
            <label>
              New password
              <input name="password" type="password" placeholder="At least 6 characters" />
            </label>
            <button type="submit">Activate account</button>
          </form>
        ) : (
          <p className="mutedCopy">This invitation link is missing a token.</p>
        )}
      </section>
    </main>
  );
}
