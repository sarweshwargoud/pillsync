import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/landing/LegalPage";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — PillSync" },
      { name: "description", content: "The terms for using PillSync." },
      { property: "og:title", content: "PillSync Terms of Service" },
      { property: "og:description", content: "The terms for using PillSync." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <LegalPage title="Terms of Service" updated="December 2026">
      <p>By using PillSync you agree to these terms.</p>
      <h2>Not medical advice</h2>
      <p>PillSync is a reminder and tracking tool. It does not provide medical advice, diagnosis or treatment. Always follow the instructions of a qualified healthcare professional and contact them about any change to your medicines.</p>
      <h2>Your responsibilities</h2>
      <ul>
        <li>Keep your sign-in details private.</li>
        <li>Check that medicine details — including those read from a prescription scan — are correct before saving them.</li>
        <li>Do not rely on PillSync as your only reminder for critical medicines.</li>
      </ul>
      <h2>Demo accounts</h2>
      <p>Demo accounts contain sample data only and may be reset at any time. Do not enter real health information into a demo account.</p>
      <h2>Availability</h2>
      <p>We work to keep PillSync available but cannot guarantee uninterrupted service.</p>
    </LegalPage>
  ),
});
