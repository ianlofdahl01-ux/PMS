import { loginPharmacist } from "./actions";

export function PharmacistLoginForm() {
  return (
    <section className="panel authPanel">
      <p className="eyebrow">Protected Access</p>
      <h1>Pharmacist sign in</h1>
      <p className="lede">
        This workspace is restricted because queue access and status changes should be attributable to a
        specific pharmacist identity.
      </p>
      <form action={loginPharmacist} className="form">
        <label>
          Username
          <input name="username" type="text" placeholder="pharmacist" />
        </label>
        <label>
          Password
          <input name="password" type="password" placeholder="Enter password" />
        </label>
        <button type="submit">Sign in</button>
      </form>
      <div className="actions">
        <a href="/invite" className="secondary">Accept invitation</a>
        <a href="/reset-password" className="secondary">Reset password</a>
      </div>
    </section>
  );
}
