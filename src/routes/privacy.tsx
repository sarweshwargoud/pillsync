import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/landing/LegalPage";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — PillSync" },
      { name: "description", content: "How PillSync collects, uses and protects your health information." },
      { property: "og:title", content: "PillSync Privacy Policy" },
      { property: "og:description", content: "How PillSync protects your health information." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <LegalPage title="Privacy Policy" updated="December 2026">
      <p>PillSync stores the information you choose to add so it can remind you about medicines and track your progress.</p>
      <h2>What we store</h2>
      <ul>
        <li>Account details: name, email address, optional phone number and date of birth.</li>
        <li>Medication details you enter or confirm from a prescription scan, schedules, dose records and stock levels.</li>
        <li>Prescription files you upload, kept in private storage.</li>
      </ul>
      <h2>Who can see it</h2>
      <ul>
        <li>You can see and manage all of your own records.</li>
        <li>Caregivers can only view patients who have been explicitly assigned to them. They cannot change prescriptions or doses.</li>
        <li>Administrators manage accounts and assignments. They see platform-wide totals, not your individual medical records.</li>
      </ul>
      <h2>Prescription scanning</h2>
      <p>When you scan a prescription, the image is processed by an AI service to read the medicine details. Results are shown to you for review and are never added automatically.</p>
      <h2>Your choices</h2>
      <p>You can edit or delete medicines and prescriptions at any time, change notification preferences, and remove a caregiver's stock permission.</p>
      <h2>Contact</h2>
      <p>Questions? Email support@pillsync.app.</p>
    </LegalPage>
  ),
});
