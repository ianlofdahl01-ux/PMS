import { submitIntake } from "./actions";

export default function IntakePage() {
  return (
    <main className="shell">
      <section className="panel">
        <p className="eyebrow">Patient Intake</p>
        <h1>Start a prescription request</h1>
        <p className="lede">
          This first workflow captures enough information to create a patient and a prescription record
          for pharmacist review.
        </p>
        <form className="form" action={submitIntake}>
          <label>
            First name
            <input name="firstName" type="text" placeholder="Jane" />
          </label>
          <label>
            Last name
            <input name="lastName" type="text" placeholder="Doe" />
          </label>
          <label>
            Date of birth
            <input name="dateOfBirth" type="date" />
          </label>
          <label>
            Email
            <input name="email" type="email" placeholder="jane@example.com" />
          </label>
          <label>
            Phone
            <input name="phone" type="tel" placeholder="(555) 010-0100" />
          </label>
          <label>
            Medication
            <input name="medicationName" type="text" placeholder="Medication name" />
          </label>
          <label>
            Quantity
            <input name="quantity" type="number" min="1" defaultValue="30" />
          </label>
          <label>
            Prescription notes
            <textarea
              name="prescriptionNotes"
              rows={5}
              placeholder="Tell the pharmacist anything important."
            />
          </label>
          <button type="submit">Submit request</button>
        </form>
      </section>
    </main>
  );
}
