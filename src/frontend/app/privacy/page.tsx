import LegalPage, { type LegalSection } from "@/components/legal/LegalPage";

export const metadata = { title: `Privacy Policy | ATS` };

const sections: LegalSection[] = [
  {
    title: "Who we are",
    paragraphs: [
      `ATS is a recruitment platform where applicants apply to jobs and HR teams review candidates. This policy explains what personal data we handle and why.`,
    ],
  },
  {
    title: "Information we collect",
    paragraphs: [
      "Account data: your email address, your name, and your password (stored in hashed form, never in plain text).",
      "Profile data you choose to provide: phone number, location, job title, links (LinkedIn, GitHub, portfolio), and a short bio.",
      "Documents: the resume (PDF) you upload.",
      "Application data: the jobs you apply to, their status, and the results of the automated analysis of your application.",
      "Technical data: your role, the date of your account creation and last login, and the session cookies described below.",
    ],
  },
  {
    title: "How we use your information",
    paragraphs: [
      "We use your data to create and secure your account, let you apply to jobs, let HR teams review applications, show you the progress of your applications, and operate and improve the platform.",
      "We do not sell your personal data and we do not use it for advertising.",
    ],
  },
  {
    title: "Automated analysis",
    paragraphs: [
      "Applications may be analyzed automatically (the \"AI analysis\" step) to help HR teams review candidates. This analysis is an aid only: hiring decisions are made by people, and you can contact us to ask for a human review of your application.",
    ],
  },
  {
    title: "Who can see your data",
    paragraphs: [
      "Your profile, resume, and applications are visible to HR users reviewing the jobs you apply to, and to administrators who manage the platform. Other applicants cannot see your data.",
      "We only share data with third parties when required by law or when needed to operate the service.",
    ],
  },
  {
    title: "Cookies",
    paragraphs: [
      "We use two essential cookies to keep you signed in: \"token\" (a short-lived access token that expires after 15 minutes) and \"refreshToken\" (an HttpOnly cookie used to renew your session, which expires after 7 days or when you log out). We do not use advertising or tracking cookies.",
    ],
  },
  {
    title: "Retention and deletion",
    paragraphs: [
      "We keep your data while your account is active. You can ask us to delete your account and the associated data at any time; administrators can also remove accounts. Some data may be kept longer only if the law requires it.",
    ],
  },
  {
    title: "Security",
    paragraphs: [
      "Access to the platform is protected by authentication and role-based permissions (applicant, HR, administrator), and connections go through HTTPS. No system is completely secure, so we cannot guarantee absolute security.",
    ],
  },
  {
    title: "Your rights",
    paragraphs: [
      "You can view and edit your profile data in the app. You can also ask us to access, correct, export, or delete your data, and to object to or restrict its processing, by contacting us.",
    ],
  },
  {
    title: "Changes to this policy",
    paragraphs: [
      "We may update this policy. The \"last updated\" date at the top shows the latest version, and we will notify users of significant changes.",
    ],
  },
  {
    title: "Contact",
    paragraphs: [`For privacy questions or requests, write to admin@ats.com`],
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="15-12-2026"
      intro="Your privacy matters to us. This policy describes the data we collect through the platform, how we use it, and the choices you have."
      sections={sections}
    />
  );
}