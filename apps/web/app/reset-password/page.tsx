import { requestPasswordResetAction, resetPasswordAction } from "./actions";

type ResetPasswordPageProps = {
  searchParams?: Promise<{
    token?: string;
    requested?: string;
    error?: string;
  }>;
};

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const resolvedSearchParams = await searchParams;
  const token = resolvedSearchParams?.token;
  const requested = resolvedSearchParams?.requested === "1";
  const error = resolvedSearchParams?.error;
  const errorMessage =
    error === "missing_password"
      ? "Enter a password before submitting this reset."
      : error === "invalid_or_used"
        ? "This reset link is invalid, expired, or has already been used."
        : error === "missing_fields"
          ? "This reset request was missing required information."
          : null;

  return (
    <main className="shell">
      <section className="panel authPanel">
        <p className="eyebrow">Password Reset</p>
        <h1>{token ? "Choose a new password" : "Request a reset link"}</h1>
        <p className="lede">
          Use your internal username to request a reset link, or finish the reset if you already have a token.
        </p>
        {requested ? (
          <p className="mutedCopy">
            If that username is eligible, a reset link has been sent through the configured notification channel.
          </p>
        ) : null}
        {errorMessage ? <p className="errorCopy">{errorMessage}</p> : null}
        {token ? (
          <form action={resetPasswordAction} className="form">
            <input type="hidden" name="token" value={token} />
            <label>
              New password
              <input name="password" type="password" placeholder="At least 6 characters" />
            </label>
            <button type="submit">Reset password</button>
          </form>
        ) : (
          <form action={requestPasswordResetAction} className="form">
            <label>
              Username
              <input name="username" type="text" placeholder="jane.pharmacist" />
            </label>
            <button type="submit">Request reset link</button>
          </form>
        )}
      </section>
    </main>
  );
}
