# Historical marketing policy drafts

Archived 7 October 2026. These templates were not accepted launch policies. They contained conflicting retention promises, automatic trial conversion and unverified support/refund commitments. Do not republish without owner and qualified review.

## Terms of Service

Unapproved historical source; retained for review, not live terms.

```tsx
import type { Metadata } from "next";
import LegalPageLayout from "../components/LegalPageLayout";
import { siteConfig } from "@/lib/siteConfig";

export const metadata: Metadata = {
  title: "Terms of Service",
};

export default function TermsPage() {
  return (
    <LegalPageLayout title="Terms of Service" updated="June 1, 2026">
      <section>
        <h2 className="text-xl font-bold text-white mb-3">1. Agreement</h2>
        <p>
          By accessing MessMaster Pro, DineMaster Pro, or our marketing websites, you agree
          to these Terms. If you use the service on behalf of an organization, you
          represent that you have authority to bind that organization.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">2. Service</h2>
        <p>
          We provide cloud software for food-service operations. Features may change as we
          improve the product. Beta or early-access features are provided &quot;as is&quot;
          without additional warranties.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">3. Accounts</h2>
        <p>
          You are responsible for safeguarding credentials and for all activity under your
          account. Notify us immediately of unauthorized access at{" "}
          <a href={`mailto:${siteConfig.supportEmail}`} className="text-primary-light hover:underline">
            {siteConfig.supportEmail}
          </a>
          .
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">4. Acceptable use</h2>
        <p>You may not misuse the platform, attempt unauthorized access, upload malware, or use the service for unlawful purposes. We may suspend accounts that violate these terms.</p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">5. Fees & trials</h2>
        <p>
          Paid plans are billed as described on our pricing page. Free trials convert to paid
          plans unless cancelled before the trial ends. Taxes may apply per Indian regulations.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">6. Limitation of liability</h2>
        <p>
          To the maximum extent permitted by law, our liability is limited to fees paid in
          the twelve months preceding the claim. We are not liable for indirect, incidental,
          or consequential damages.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">7. Governing law</h2>
        <p>
          These Terms are governed by the laws of India. Disputes shall be subject to the
          exclusive jurisdiction of courts in Bangalore, Karnataka.
        </p>
      </section>
    </LegalPageLayout>
  );
}
```
## Privacy Policy

Unapproved historical source; retained for review, not live terms.

```tsx
import type { Metadata } from "next";
import LegalPageLayout from "../components/LegalPageLayout";
import { siteConfig } from "@/lib/siteConfig";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How MessMaster Pro collects, uses, and protects your data.",
};

export default function PrivacyPage() {
  return (
    <LegalPageLayout title="Privacy Policy" updated="June 1, 2026">
      <section>
        <h2 className="text-xl font-bold text-white mb-3">1. Introduction</h2>
        <p>
          {siteConfig.legalName} (&quot;we&quot;, &quot;us&quot;) operates MessMaster Pro and
          DineMaster Pro. This policy explains what personal data we collect when you use
          our websites and applications, how we use it, and your rights under applicable
          law including India&apos;s Digital Personal Data Protection Act, 2023.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">2. Data we collect</h2>
        <ul className="list-disc pl-6 space-y-2">
          <li>
            <strong className="text-white">Account data:</strong> name, email, phone,
            organization name, password (stored hashed).
          </li>
          <li>
            <strong className="text-white">Business data:</strong> mess/restaurant
            details, menus, inventory, orders, subscriber records, and staff information
            you enter into the platform.
          </li>
          <li>
            <strong className="text-white">Technical data:</strong> IP address, browser
            type, device information, and usage logs for security and reliability.
          </li>
          <li>
            <strong className="text-white">Contact data:</strong> information submitted
            via demo or contact forms.
          </li>
        </ul>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">3. How we use data</h2>
        <p>We process data to provide the service, authenticate users, improve the product, send transactional communications, comply with law, and prevent fraud. We do not sell your personal data to third parties.</p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">4. Storage & security</h2>
        <p>
          Data is stored on secure cloud infrastructure (including PostgreSQL hosted via
          Supabase or equivalent). We use encryption in transit (HTTPS), access controls,
          and organization-scoped isolation so each customer&apos;s data remains separate.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">5. Retention</h2>
        <p>
          We retain account and business data while your subscription is active. Upon
          account deletion, we remove or anonymize personal data within 90 days unless
          retention is required by law.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">6. Your rights</h2>
        <p>
          You may request access, correction, or deletion of your personal data by emailing{" "}
          <a href={`mailto:${siteConfig.supportEmail}`} className="text-primary-light hover:underline">
            {siteConfig.supportEmail}
          </a>
          . We will respond within 30 days.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">7. Contact</h2>
        <p>
          Questions about this policy: {siteConfig.supportEmail}, {siteConfig.location}.
        </p>
      </section>
    </LegalPageLayout>
  );
}
```
## Refund Policy

Unapproved historical source; retained for review, not live terms.

```tsx
import type { Metadata } from "next";
import LegalPageLayout from "../components/LegalPageLayout";
import { siteConfig } from "@/lib/siteConfig";

export const metadata: Metadata = {
  title: "Refund Policy",
};

export default function RefundPage() {
  return (
    <LegalPageLayout title="Refund Policy" updated="June 1, 2026">
      <section>
        <h2 className="text-xl font-bold text-white mb-3">Free trial</h2>
        <p>
          Starter and trial plans require no payment. You may cancel anytime during the
          14-day Pro trial without charge if you have not been billed.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">Paid subscriptions</h2>
        <p>
          Monthly and annual subscriptions are generally non-refundable once the billing
          period has started. If you experience a critical service outage caused by us for
          more than 48 consecutive hours, contact{" "}
          <a href={`mailto:${siteConfig.supportEmail}`} className="text-primary-light hover:underline">
            {siteConfig.supportEmail}
          </a>{" "}
          within 14 days for a prorated credit at our discretion.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">Cancellation</h2>
        <p>
          You may cancel renewal from account settings or by emailing support. Access
          continues until the end of the paid period; data export is available before
          closure.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">Enterprise</h2>
        <p>Custom contracts may include separate refund terms documented in your order form.</p>
      </section>
    </LegalPageLayout>
  );
}
```
## Cookie Policy

Unapproved historical source; retained for review, not live terms.

```tsx
import type { Metadata } from "next";
import LegalPageLayout from "../components/LegalPageLayout";

export const metadata: Metadata = {
  title: "Cookie Policy",
};

export default function CookiesPage() {
  return (
    <LegalPageLayout title="Cookie Policy" updated="June 1, 2026">
      <section>
        <h2 className="text-xl font-bold text-white mb-3">What are cookies?</h2>
        <p>
          Cookies are small text files stored on your device. We use them to keep you
          signed in, remember preferences, and understand how visitors use our marketing
          site.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">Types we use</h2>
        <ul className="list-disc pl-6 space-y-2">
          <li>
            <strong className="text-white">Essential:</strong> authentication and security
            (required for the app to work).
          </li>
          <li>
            <strong className="text-white">Analytics:</strong> optional usage statistics to
            improve the product (only with consent where required).
          </li>
        </ul>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white mb-3">Managing cookies</h2>
        <p>
          You can control cookies through your browser settings. Disabling essential
          cookies may prevent login to the application.
        </p>
      </section>
    </LegalPageLayout>
  );
}
```
