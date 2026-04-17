const statuses = [
  "Prescription received",
  "Pharmacist review",
  "Insurance or payment check",
  "Ready for shipment"
];

export default function HomePage() {
  return (
    <main className="shell">
      <section className="hero">
        <p className="eyebrow">Pharmacy MVP</p>
        <h1>Prescription intake that feels modern for patients and operational for pharmacies.</h1>
        <p className="lede">
          This first slice is built to validate onboarding, prescription submission, pharmacist review,
          and live status updates.
        </p>
        <div className="actions">
          <a href="/intake" className="primary">Start intake</a>
          <a href="/status" className="secondary">Track prescription</a>
          <a href="/pharmacist" className="secondary">Open pharmacist queue</a>
        </div>
      </section>

      <section className="panel">
        <h2>First workflow</h2>
        <ul className="statusList">
          {statuses.map((status) => (
            <li key={status}>{status}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}
