import { submitIntake } from "./actions";

const commonInsuranceOptions = [
  "UnitedHealthcare",
  "Blue Cross Blue Shield",
  "Aetna",
  "Cigna",
  "Humana"
] as const;

const dosageFormOptions = [
  "tablet",
  "capsule",
  "injection",
  "liquid",
  "cream",
  "inhaler",
  "patch",
  "other"
] as const;

const quantityUnitOptions = [
  "tablets",
  "capsules",
  "mL",
  "pens",
  "patches",
  "devices",
  "vials"
] as const;

export default function IntakePage() {
  return (
    <main className="shell intakeShell">
      <section className="panel intakePanel">
        <p className="eyebrow">Patient Intake</p>
        <h1>Start a prescription request</h1>
        <p className="lede">
          This first workflow captures enough information to create a patient and a prescription record
          for pharmacist review.
        </p>
        <form className="form intakeForm" action={submitIntake}>
          <section className="intakeSection">
            <div className="intakeSectionHeader">
              <p className="eyebrow">Patient</p>
              <h2>Who is this prescription for?</h2>
            </div>
            <div className="intakeGrid">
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
            </div>
          </section>

          <section className="intakeSection">
            <div className="intakeSectionHeader">
              <p className="eyebrow">Coverage</p>
              <h2>Insurance information</h2>
            </div>
            <div className="intakeGrid">
              <label>
            Insurance payer
            <select name="insurancePayerPreset" defaultValue={commonInsuranceOptions[0]}>
              {commonInsuranceOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
              <option value="other">Other / not listed</option>
            </select>
              </label>
              <label>
            Other insurance name, if not listed
            <input name="insurancePayerName" type="text" placeholder="Kaiser Permanente" />
              </label>
              <label>
            Member ID
            <input name="insuranceMemberId" type="text" placeholder="Member ID" />
              </label>
              <label>
            Group number
            <input name="insuranceGroupNumber" type="text" placeholder="Optional group number" />
              </label>
            </div>
            <fieldset className="intakeFieldset">
              <legend>Notification preferences</legend>
              <div className="intakeToggleGrid">
                <label className="intakeToggle">
                  <input name="emailEnabled" type="checkbox" defaultChecked />
              Email me prescription updates
                </label>
                <label className="intakeToggle">
                  <input name="smsEnabled" type="checkbox" defaultChecked />
              Text me prescription updates
                </label>
              </div>
            </fieldset>
          </section>

          <section className="intakeSection">
            <div className="intakeSectionHeader">
              <p className="eyebrow">Medication</p>
              <h2>Prescription details</h2>
              <p className="mutedCopy">
                Add the strength, form, and supply details so the request is easier for the pharmacy team to review.
              </p>
            </div>
            <div className="intakeGrid">
              <label>
              Medication name
                <input name="medicationName" type="text" placeholder="Rosuvastatin" />
              </label>
              <label>
              Strength
                <input name="medicationStrength" type="text" placeholder="10 mg" />
              </label>
              <label>
              Dosage form
                <select name="dosageForm" defaultValue={dosageFormOptions[0]}>
                  {dosageFormOptions.map((option) => (
                    <option key={option} value={option}>
                      {option.charAt(0).toUpperCase() + option.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
              Quantity
                <input name="quantity" type="number" min="1" defaultValue="30" />
              </label>
              <label>
              Quantity unit
                <select name="quantityUnit" defaultValue={quantityUnitOptions[0]}>
                  {quantityUnitOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
              <label>
              Days supply
                <input name="daysSupply" type="number" min="1" defaultValue="30" />
              </label>
              <label className="intakeFullWidth">
              Directions
                <textarea
                  name="directions"
                  rows={3}
                  placeholder="Example: Take 1 tablet by mouth once daily."
                />
              </label>
              <label className="intakeFullWidth">
            Additional prescription notes
                <textarea
                  name="prescriptionNotes"
                  rows={5}
                  placeholder="Tell the pharmacist anything else that is important."
                />
              </label>
            </div>
          </section>
          <div className="intakeSubmitRow">
            <button type="submit">Submit request</button>
          </div>
        </form>
      </section>
    </main>
  );
}
