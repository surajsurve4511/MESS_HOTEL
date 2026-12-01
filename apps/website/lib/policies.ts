/** Owner-authorized policy text, based on actual product scope. Codex, 2026-10-16. */
export interface PolicySection { heading: string; paragraphs: string[] }
export interface PublicPolicy { title: string; introduction: string; sections: PolicySection[] }

export const policyIdentity = {
  operator: 'SURVE COMPANY', brand: 'HospitalityOS', address: 'Shivaji Nagar, Pune, Maharashtra, India',
  version: '2026-10-16', updated: '16 October 2026',
};
export const policies: Record<string, PublicPolicy> = {
  'Privacy Policy': {
    title: 'Privacy Policy',
    introduction: 'SURVE COMPANY operates HospitalityOS. This notice describes the website, account and business-operation data handled through our service. A restaurant, mess or property using HospitalityOS remains responsible for the customer and staff information it chooses to record.',
    sections: [
      { heading: 'Information and purposes', paragraphs: [
        'Account details can include your name, email, phone, business identity, staff assignments and authentication/security events. Enabled business workflows can record members, purchased terms, attendance, invoices, receipts, adjustments, guest orders and feedback. These records support account access, the service requested, explainable balances, support and fraud prevention.',
        'Menu images are public content. Do not upload identity documents, payment credentials or other private information as dish images. Avoid recording health details, government identifiers or unnecessary customer information in free-text notes.',
      ] },
      { heading: 'Website visits and enquiries', paragraphs: [
        'The demonstration uses clearly labelled synthetic examples. The contact page opens email or an explicitly selected third-party contact channel; it does not claim that a message has been submitted to our servers. Hosting providers may process connection and security information when serving the website.',
        'Do not send passwords, one-time codes, UPI PINs, full card details or private guest links in support messages. We may request sufficient non-sensitive information to verify an account or investigate a transaction.',
      ] },
      { heading: 'Service providers and access', paragraphs: [
        'The application uses Supabase for identity and data services. Razorpay is used for configured platform subscription checkout; a test checkout does not move real money. Hosting and contact providers depend on the deployment and the contact channel you choose. Their own notices apply to their services.',
        'Business records are made available to authorized users for their assigned functions. We do not sell personal information or use customer records for advertising. We may disclose information where required by applicable law or to investigate misuse, with access limited to the relevant purpose. Confirm deployment regions and contractual processing arrangements with us before onboarding regulated or location-restricted data.',
      ] },
      { heading: 'Retention, corrections and deletion', paragraphs: [
        'We retain information while needed to provide the service, resolve disputes, protect accounts or meet applicable record-keeping obligations. Financial history and audit evidence may need to be retained after an account closes. Closing a location does not delete its historical transactions.',
        'Request access, correction, export, consent withdrawal or deletion through the contact below, or contact the business that collected your information. We verify identity and authority before acting, explain required retention or technical limits, and do not describe a pending request as completed. No automatic deletion or fixed backup-erasure deadline is promised by this notice.',
      ] },
      { heading: 'Choices, security and changes', paragraphs: [
        'Provide only information necessary for the service. Withdrawing information required for an account or transaction may prevent that function from continuing; mandatory financial records may still need retention. This service is intended for business users; operators must obtain any permissions required before recording children’s information.',
        'Authentication, authorization and other safeguards reduce risk but cannot guarantee absolute security. Report suspected unauthorized access promptly. We will investigate and handle affected-person and regulatory communications as required by the law applicable to the incident. Material changes to this notice will be identified with an updated version; a notice does not retroactively rewrite purchased service terms.',
      ] },
    ],
  },
  'Terms of Service': {
    title: 'Terms of Service',
    introduction: 'HospitalityOS is operated by SURVE COMPANY, Shivaji Nagar, Pune, Maharashtra, India. These terms describe permitted access to the website and software. A paid service requires a specific order or agreement identifying the seller, enabled product, price, tax treatment, period, support and applicable policies before payment.',
    sections: [
      { heading: 'Scope and eligibility', paragraphs: [
        'You must have authority to act for the business or account you use. Keep credentials private, maintain accurate account details and use assigned access only. Platform administrator status does not authorize access to a merchant’s financial actions.',
        'The initial pilot is fixed-period MessMaster with staff-assisted service and manual merchant receipt recording. DineMaster and StayServe are previews unless a separate written agreement and accepted deployment enable their sale. Demonstrations are synthetic; a screen, specification or passing unit test is not a promise that a feature is available in your deployment.',
      ] },
      { heading: 'Acceptable use and business responsibilities', paragraphs: [
        'Do not access another business’s records, bypass access controls, forge receipts, submit unlawful content, send unsolicited campaigns or use the service to obtain secrets. You are responsible for the accuracy and lawful use of records and public menu content you supply.',
        'Each merchant remains responsible for its food, accommodation, service delivery, tax invoices, customer communications and lawful treatment of members and staff. HospitalityOS is software; it is not a bank, payment-verification service, food seller or substitute for the merchant’s legal and accounting duties.',
      ] },
      { heading: 'Subscriptions and payments', paragraphs: [
        'The agreed order must state the INR amount, applicable taxes, billing period, renewal method and cancellation terms. A quotation or unvalidated pricing hypothesis is not a binding purchase. No undisclosed automatic conversion from a demo or trial to a paid plan is authorized.',
        'Platform subscriptions and merchant collections are separate. A staff-entered cash, UPI or card receipt records the operator’s evidence and is not independent bank confirmation. Test checkout has no monetary value. Live checkout remains subject to release acceptance and deliberate operator enablement.',
      ] },
      { heading: 'Cancellation, service interruptions and records', paragraphs: [
        'Request subscription cancellation through support or the available account workflow. Cancelling renewal does not itself refund a payment or erase historical obligations. Review the Refund Policy and your agreed order for the remedy applicable to your transaction.',
        'Do not rely on an unaccepted preview, offline function, printer or PMS connection for essential operations. No uptime SLA or recovery deadline applies unless agreed in writing. We may restrict access to investigate abuse, security incidents or unlawful use, while preserving records and handling legitimate closeout requests as required.',
      ] },
      { heading: 'Rights, complaints and governing framework', paragraphs: [
        'SURVE COMPANY and its licensors retain software and branding rights; you retain rights in content and business records you lawfully supply. Access does not transfer ownership of the software. Request a scoped export before account closure; export and retention limits will be explained rather than implied to be automatic.',
        'Indian law applies subject to mandatory rights that apply to the customer or transaction. Nothing in these terms removes statutory consumer remedies, permits fraud or excludes a liability that cannot lawfully be excluded. Complaints may be raised through the contact below and through legally available forums. We do not impose an invented exclusive court location or an undisclosed arbitration process.',
      ] },
    ],
  },
  'Refund Policy': {
    title: 'Refund Policy',
    introduction: 'This policy distinguishes SURVE COMPANY’s software subscription charges from money collected by an independent mess, restaurant or property. An approval, accounting credit or pending refund is not proof that money has been returned.',
    sections: [
      { heading: 'Software subscription requests', paragraphs: [
        'Contact SURVE COMPANY for duplicate or unauthorized charges, a service not supplied as agreed, or another refund request. Include the subscription or payment reference, payment date, amount, reason and a safe contact method. Do not send a card number, password, OTP or UPI PIN.',
        'We review the payment facts, your agreed order, supplied service and applicable law. There is no blanket forfeiture or universal non-refundable rule. We will communicate the decision and reasons; where a refund is due, we will arrange the appropriate return through the payment channel and provide a reference when available. Banking/provider processing time is not a guaranteed credit date.',
      ] },
      { heading: 'Merchant fees and member balances', paragraphs: [
        'For meal, restaurant or room-service payments made to a merchant, contact that merchant first. Its disclosed purchased terms and applicable law govern the service remedy. Ordinary skips on an agreed fixed-period mess plan do not automatically reduce fees or extend validity; an authorized adjustment must be recorded separately.',
        'A fee credit reduces the recorded charge. A refund reservation sets funds aside in the ledger. An actual return needs its own verified evidence and posting. Software records of a manual return are identified as staff recorded, not bank/provider verified. The application does not automatically initiate merchant bank transfers.',
      ] },
      { heading: 'Pending outcomes and statutory remedies', paragraphs: [
        'A timeout or lost response does not authorize a second payment or refund. Keep the original reference and ask for reconciliation. An unresolved or disputed transaction remains pending until its actual outcome is established.',
        'Contact us with a complaint about the software or its records. We aim to acknowledge complaints within 48 hours and resolve them within one month, or explain the investigation and applicable next steps. These targets do not limit a shorter mandatory deadline, statutory remedy, bank dispute or legally available complaint process.',
      ] },
    ],
  },
  'Cookie Policy': {
    title: 'Cookie Policy',
    introduction: 'HospitalityOS uses browser storage for account sessions, preferences and recoverable order requests. The current marketing implementation does not include advertising trackers or an optional analytics integration.',
    sections: [
      { heading: 'Essential storage', paragraphs: [
        'Supabase authentication clients store session information so signed-in users can maintain and refresh access. The workspace also stores the current API token and an identifier-only location preference. Security decisions are rechecked by the server; a saved preference does not grant access.',
        'Recoverable staff order requests use session storage scoped to the user, business and location. These may contain order/customer details and are retained until acceptance or reconciled cancellation is verified. Keep the tab when an outcome is uncertain; clearing browser storage can remove the local recovery reference without cancelling a server order.',
      ] },
      { heading: 'Third parties and optional functions', paragraphs: [
        'Opening a payment, scheduling, Telegram or other external link may let that provider use its own cookies and storage under its policy. A hosting deployment may also use operational security cookies. The exact provider/deployment configuration must be checked for that environment.',
        'Optional advertising or analytics storage is not enabled merely by accepting these terms. If introduced, its purpose, providers and applicable consent controls must be disclosed before activation. We do not label essential session storage as optional tracking.',
      ] },
      { heading: 'Your controls', paragraphs: [
        'You can sign out and use browser controls to inspect or clear cookies, local storage and session storage. Blocking essential storage may prevent sign-in, preferences or pending-order recovery from working. On shared devices, sign out, close your session and protect any downloaded records or copied private guest links.',
        'Use the contact below for privacy questions. This policy covers the disclosed implementation, not a guarantee that every future host or external service uses identical storage.',
      ] },
    ],
  },
};
