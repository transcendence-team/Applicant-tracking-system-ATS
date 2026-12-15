import LegalPage, { type LegalSection } from "@/components/legal/LegalPage";

export const metadata = { title: `Terms of Service | ATS` };

const sections: LegalSection[] = [
  {
    title: "Acceptance of the terms",
    paragraphs: [
      `By creating an account or using ATS, you agree to these terms and to our Privacy Policy. If you do not agree, please do not use the platform.`,
    ],
  },
  {
    title: "Accounts",
    paragraphs: [
      "You must provide accurate information and keep your password confidential. You are responsible for all activity under your account. Tell us immediately if you suspect unauthorized access.",
      "Accounts have a role (applicant, HR, or administrator) that determines what you can access. Registration creates applicant accounts; HR and administrator accounts are created by administrators.",
    ],
  },
  {
    title: "Acceptable use",
    paragraphs: [
      "You agree not to provide false or misleading information, impersonate another person, upload malicious files, attempt to access data or features you are not authorized to use, disrupt the platform, or use it for any unlawful purpose.",
    ],
  },
  {
    title: "Your content",
    paragraphs: [
      "You keep ownership of the content you provide, such as your profile and resume. You give us permission to store, process, and display it as needed to run the service, including showing it to HR users and administrators as described in the Privacy Policy.",
      "You are responsible for making sure you have the right to share the content you upload.",
    ],
  },
  {
    title: "Job postings and HR users",
    paragraphs: [
      "HR users must post accurate job offers, must use applicants' data only for recruitment purposes, and must not discriminate unlawfully when reviewing candidates.",
    ],
  },
  {
    title: "Automated analysis",
    paragraphs: [
      "The AI analysis of applications is provided to assist reviewers. It may be inaccurate, it does not guarantee any outcome, and it is not the final decision on an application.",
    ],
  },
  {
    title: "Availability",
    paragraphs: [
      "We try to keep the platform available, but we do not guarantee uninterrupted or error-free service. We may change, suspend, or discontinue features at any time.",
    ],
  },
  {
    title: "Suspension and termination",
    paragraphs: [
      "We may suspend or delete accounts that violate these terms. You may stop using the platform and ask us to delete your account at any time.",
    ],
  },
  {
    title: "Disclaimer and limitation of liability",
    paragraphs: [
      "The platform is provided \"as is\", without warranties of any kind. To the extent permitted by law, we are not liable for indirect or consequential damages, for hiring decisions made by employers, or for the content posted by users.",
    ],
  },
  {
    title: "Changes to the terms",
    paragraphs: [
      "We may update these terms. Continuing to use the platform after an update means you accept the new version.",
    ],
  },
  {
    title: "Contact",
    paragraphs: [`Questions about these terms can be sent to admin@ats.com`],
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      updated="15-12-2026"
      intro="These terms govern your use of the platform. Please read them carefully."
      sections={sections}
    />
  );
}