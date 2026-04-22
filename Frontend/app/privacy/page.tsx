import Link from "next/link";

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-white text-slate-900">
      <section className="mx-auto max-w-5xl px-6 py-16 sm:py-24">
        <div className="mb-10">
          <p className="text-sm font-medium tracking-wider text-slate-500 uppercase">
            Privacy Policy
          </p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">
            Privacy Policy
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-slate-600 sm:text-lg">
            This Privacy Policy explains how we collect, use, disclose, store,
            and protect personal data when you visit our website, contact us,
            use our services, or interact with our brand in the United Arab
            Emirates, the GCC, and elsewhere.
          </p>
          <p className="mt-3 text-sm text-slate-500">
            Last updated: April 22, 2026
          </p>
        </div>

        <div className="space-y-10 text-slate-700">
          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              1. Who we are
            </h2>
            <p className="mt-4 leading-7">
              This website is operated by <strong>Marketing as Art</strong>{" "}
              (“we”, “us”, “our”). We provide creative, branding, marketing, and
              related digital services. For the purposes of applicable data
              protection laws, we are generally the controller of personal data
              collected through this website and our direct communications.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              2. Scope of this policy
            </h2>
            <p className="mt-4 leading-7">
              This Policy applies to personal data collected through our website,
              contact forms, email, calls, messages, social channels, lead
              generation campaigns, client onboarding, support interactions, and
              any other online or offline interaction where we process personal
              data in connection with our business.
            </p>
            <p className="mt-4 leading-7">
              It is designed to align with the UAE Personal Data Protection Law
              (Federal Decree-Law No. 45 of 2021) and related privacy practices
              commonly expected across the GCC, including transparency, lawful
              processing, data minimization, and user rights.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              3. Personal data we collect
            </h2>
            <p className="mt-4 leading-7">
              We may collect the following categories of personal data:
            </p>
            <ul className="mt-4 list-disc space-y-2 pl-6 leading-7">
              <li>Identity data such as name, company name, and job title.</li>
              <li>Contact data such as email address, phone number, and country.</li>
              <li>Communication data such as messages, enquiries, and feedback.</li>
              <li>Account or project data if you become a client or partner.</li>
              <li>Technical data such as IP address, browser type, device type, and log data.</li>
              <li>Usage data such as pages visited, time spent, and interaction patterns.</li>
              <li>Marketing data such as preferences, newsletter subscriptions, and campaign responses.</li>
              <li>Billing and transaction data where applicable for contracted services.</li>
            </ul>
            <p className="mt-4 leading-7">
              We do not intentionally collect sensitive personal data unless it is
              necessary for a specific service, you choose to provide it, or we
              are required to process it under law.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              4. How we collect data
            </h2>
            <p className="mt-4 leading-7">
              We collect personal data directly from you when you fill out forms,
              contact us, request services, subscribe to communications, or enter
              into a contract with us. We may also collect information
              automatically through cookies, analytics tools, security logs, and
              similar technologies.
            </p>
            <p className="mt-4 leading-7">
              In some cases, we may receive data from third parties such as
              business partners, referral sources, advertising platforms,
              analytics providers, or publicly available professional sources,
              where permitted by law.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              5. Why we use your data
            </h2>
            <p className="mt-4 leading-7">
              We process personal data for the following purposes:
            </p>
            <ul className="mt-4 list-disc space-y-2 pl-6 leading-7">
              <li>To respond to enquiries and provide support.</li>
              <li>To deliver proposals, services, and project communications.</li>
              <li>To onboard and manage client relationships.</li>
              <li>To send administrative messages, service updates, and invoices.</li>
              <li>To improve our website, services, and user experience.</li>
              <li>To run marketing campaigns, newsletters, and promotions where allowed.</li>
              <li>To maintain security, prevent fraud, and protect our systems.</li>
              <li>To comply with legal, regulatory, accounting, and tax obligations.</li>
            </ul>
            <p className="mt-4 leading-7">
              We only process personal data where we have a lawful basis to do
              so, such as your consent, the need to perform a contract, a legal
              obligation, legitimate interests, or another basis recognized under
              applicable law.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              6. Legal bases for processing
            </h2>
            <p className="mt-4 leading-7">
              Depending on the activity, we may process your personal data based
              on one or more of the following:
            </p>
            <ul className="mt-4 list-disc space-y-2 pl-6 leading-7">
              <li>Your consent, where required and freely given.</li>
              <li>Performance of a contract or steps before entering into a contract.</li>
              <li>Compliance with legal obligations.</li>
              <li>Legitimate interests, such as operating, securing, and improving our business.</li>
              <li>Protection of vital interests or public interest where applicable.</li>
            </ul>
            <p className="mt-4 leading-7">
              If we rely on consent, you may withdraw it at any time without
              affecting the lawfulness of processing carried out before the
              withdrawal.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              7. Cookies and analytics
            </h2>
            <p className="mt-4 leading-7">
              We use cookies and similar technologies to operate the website,
              remember preferences, analyze traffic, and improve performance.
              Some cookies are essential, while others help us understand how the
              site is used and how our campaigns perform.
            </p>
            <p className="mt-4 leading-7">
              You can control cookies through your browser settings and, where
              available, through any cookie banner or preference tool on the
              website. Disabling certain cookies may affect website functionality.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              8. Sharing your data
            </h2>
            <p className="mt-4 leading-7">
              We may share personal data with trusted third parties only when
              necessary for the purposes described in this Policy. These may
              include hosting providers, cloud infrastructure providers,
              analytics services, email delivery services, customer support tools,
              professional advisers, and payment or invoicing partners.
            </p>
            <p className="mt-4 leading-7">
              We may also disclose personal data where required by law,
              regulation, court order, or to protect our rights, users, clients,
              systems, or property. We do not sell personal data.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              9. International transfers
            </h2>
            <p className="mt-4 leading-7">
              Because our tools, hosting, and service providers may operate
              outside the UAE or GCC, your personal data may be transferred and
              processed in other countries. Where required, we take reasonable
              measures to ensure appropriate safeguards for those transfers.
            </p>
            <p className="mt-4 leading-7">
              These safeguards may include contractual protections, restricted
              access, security controls, and reliance on recognized lawful
              transfer mechanisms. By using our services, you acknowledge that
              cross-border processing may occur where needed to deliver the
              website and our services.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              10. Data retention
            </h2>
            <p className="mt-4 leading-7">
              We keep personal data only for as long as necessary to fulfill the
              purposes described in this Policy, to provide services, to comply
              with legal obligations, to resolve disputes, and to enforce our
              agreements.
            </p>
            <p className="mt-4 leading-7">
              Retention periods vary depending on the type of data and the reason
              it was collected. When data is no longer needed, we delete it or
              anonymize it securely.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              11. Data security
            </h2>
            <p className="mt-4 leading-7">
              We use appropriate technical and organizational safeguards to help
              protect personal data against unauthorized access, loss, misuse,
              alteration, or disclosure. These measures may include access
              controls, encryption where appropriate, secure hosting, logging,
              and internal policies.
            </p>
            <p className="mt-4 leading-7">
              No method of transmission or storage is completely secure, so we
              cannot guarantee absolute security. However, we continuously review
              our controls and adjust them based on risk and business needs.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              12. Your rights
            </h2>
            <p className="mt-4 leading-7">
              Subject to applicable law, you may have rights to access your data,
              correct inaccurate information, request deletion, object to or
              restrict certain processing, withdraw consent, and request a copy
              of your data in a portable format where applicable.
            </p>
            <p className="mt-4 leading-7">
              You may also have the right to complain to the relevant data
              protection authority if you believe your rights have been
              infringed. We will respond to verified requests within a reasonable
              timeframe and may ask for information to confirm your identity.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              13. Marketing communications
            </h2>
            <p className="mt-4 leading-7">
              We may send you marketing communications where permitted by law or
              where you have opted in. You can unsubscribe at any time by using
              the link in the message or by contacting us directly.
            </p>
            <p className="mt-4 leading-7">
              Even if you opt out of marketing messages, we may still send you
              important service, contractual, or legal notices when necessary.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              14. Children’s privacy
            </h2>
            <p className="mt-4 leading-7">
              Our website and services are not intended for children, and we do
              not knowingly collect personal data from children without
              appropriate authorization where required by law. If you believe a
              child has provided us with personal data, please contact us so we
              can review and delete it where appropriate.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              15. Third-party links
            </h2>
            <p className="mt-4 leading-7">
              Our website may contain links to third-party websites, platforms,
              or services. We are not responsible for the privacy practices or
              content of those third parties, and we encourage you to review
              their privacy policies before using them.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              16. Updates to this policy
            </h2>
            <p className="mt-4 leading-7">
              We may update this Privacy Policy from time to time to reflect
              operational, legal, technical, or regulatory changes. The revised
              version will be posted on this page with an updated “Last updated”
              date.
            </p>
            <p className="mt-4 leading-7">
              Your continued use of the website after changes are posted
              indicates acceptance of the updated Policy to the extent permitted
              by law.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-slate-900">
              17. Contact us
            </h2>
            <p className="mt-4 leading-7">
              If you have questions about this Privacy Policy or how we handle
              personal data, contact us at:
            </p>
            <div className="mt-4 rounded-2xl bg-slate-50 p-5 leading-7">
              <p>
                <strong>Email:</strong>{" "}
                <Link
                  href="mailto:privacy@marketingasart.com"
                  className="text-slate-900 underline decoration-slate-300 underline-offset-4"
                >
                  privacy@marketingasart.com
                </Link>
              </p>
              <p>
                <strong>Region:</strong> United Arab Emirates / GCC
              </p>
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}