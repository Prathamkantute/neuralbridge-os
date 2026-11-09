---
title: Master Services Agreement
description: The main contract for a software build. Standard clauses are inserted word for word; the Drafter writes only the project-specific sections. Signed together with the Commercial Schedule (Schedule A) and the Requirements Schedule (Schedule B). Have an advocate review before signing.
---
## Parties

<!-- Two blocks: CLIENT and SERVICE PROVIDER.
CLIENT: legal name, legal form (partnership firm, company, LLP, proprietorship), registered address, GSTIN, and the authorised signatory's name and designation. Use only register entries. Anything missing is [TO CONFIRM: ...].
SERVICE PROVIDER: use the NeuralBridge details. NeuralBridge is a sole proprietorship, so the legal party is the proprietor trading as NeuralBridge. Address and PAN/GSTIN are [TO CONFIRM] unless in the register.
End with: Each is a "Party"; together the "Parties". -->

## Background and purpose

<!-- Lettered paragraphs A, B, C...: what the client's business does, what problem it wants solved, and that this Agreement records the agreed scope, responsibilities and acceptance standards for this release. Facts only from the register. No claims about NeuralBridge's past work. -->

## 1. Definitions
<!-- fixed -->
In this Agreement:

- "Agreement" means this Master Services Agreement, Schedule A (Commercial Schedule), Schedule B (Requirements Schedule) and every approved Change Request.
- "Software" means the software described in Schedule B, and any fixes or changes delivered under an approved Change Request.
- "Release" means the set of functionality described in Schedule B for this engagement.
- "Stage" means one delivery stage listed in Section 10, with its own acceptance.
- "Client Data" means information belonging to or supplied by the Client, including customer, staff, product, price, order, bill, payment and report information entered into or produced by the Software.
- "Change Request" means a written request to change an agreed requirement, workflow, design, integration, deliverable, technical requirement or timeline.
- "Defect" means a material failure of delivered Software to meet a requirement or acceptance test written in Schedule B or in an approved Change Request.
- "Acceptance" has the meaning given in Section 16.
- "Go-Live" means the date the Client starts using the Software for its day-to-day business.
- "Working Day" means a day other than a Saturday, Sunday or public holiday at the Client's place of business.

## 2. Documents forming this Agreement
<!-- fixed -->
This Agreement is made up of this document, Schedule A (Commercial Schedule), Schedule B (Requirements Schedule) and approved Change Requests.

If they conflict: an approved Change Request overrides Schedule B for the requirement it changes; Schedule A decides all fees, payment terms and money matters; Schedule B decides what the Software must do and how it is tested; this document decides all other legal terms.

No work starts until this Agreement and Schedule A have been signed by both Parties.

## 3. Existing demonstration

<!-- Only if the register confirms that NeuralBridge built and showed a demonstration to this client: say what was shown and when, then keep these points: the demonstration may contain sample records and unfinished functionality; it does not override Schedule B; where it conflicts with Schedule B, Schedule B governs; it is not a promise that any part of it is ready for real use.
If the register does not confirm a demonstration, write exactly: "Not applicable. No demonstration forms part of this Agreement." Never invent one. -->

## 4. Scope of work

<!-- Numbered modules (4.1, 4.2 ...). For each: a short plain description and the Schedule B requirement IDs it covers. Every module must be bounded. Use only register entries and source material. Anything not yet agreed by the client is written as an open decision, not as scope. -->

## 5. Platform, devices and environments

<!-- How each user group uses the Software (for example: web app in a browser, installable web app, Android app installed directly), the minimum supported devices and browsers, and which functions work with a weak or no network connection. Only what the register confirms. If the platform is not decided, say so as an open decision and do not describe offline behaviour. -->

## 6. Integrations

<!-- Each external system (for example accounting software, SMS, messaging): what data is read, what data is written, who owns the account, and what access the client must give. Default is read-only: no data is written into a client system without the client's prior written permission. Where feasibility is unknown and the register does not record an agreed approach, propose a short feasibility check before the integration is built, with its result confirmed in writing, and mark it "(NeuralBridge proposal)". -->

## 7. Data migration

<!-- What existing data NeuralBridge will load (lists, opening balances, prices, users), in what format the client supplies it, and that the client checks and confirms migrated data before Go-Live. Any data entry beyond the listed migration is excluded. -->

## 8. Training, pilot and go-live

<!-- Who is trained, in which languages, how many sessions only if confirmed, whether a pilot with a small group runs before Go-Live, and what support NeuralBridge gives during Go-Live. Unconfirmed numbers are [TO CONFIRM]. -->

## 9. Project-specific exclusions

<!-- Numbered list of exclusions specific to this project, taken only from the register and the source material, cited. The standard exclusions in the next section are inserted automatically; do not repeat them. If the register and source give none, write: "No project-specific exclusions beyond the standard exclusions below." -->

## 9A. Standard exclusions
<!-- fixed -->
Unless added through an approved Change Request, the following are not included:

1. Any function, report, integration or deliverable not written in Schedule B.
2. Publication on any app store.
3. Changes to the Client's other systems, including its accounting software.
4. Statutory e-invoicing, e-way bills or other government e-filing.
5. Automated messages sent through paid business messaging services.
6. Data entry beyond the data migration described in Section 7.
7. Hosting, domain, SMS, messaging and other third-party fees.
8. Tax, accounting and legal advice.
9. Support after the warranty period, unless agreed in a separate support agreement.

## 10. Delivery stages

<!-- If the register does not record agreed stages, propose them and mark the section's opening sentence "(NeuralBridge proposal)". A table: Stage | What is delivered (Schedule B IDs) | What must be received from the client before it starts. Only include items that are in scope or clearly marked as open decisions. Order stages by what unblocks fastest. Put money-handling functions (payments, dues, billing) in their own stage. Put any integration with an unknown feasibility after its feasibility check. Each stage has its own acceptance under Section 16 and its own payment under Schedule A. No dates unless confirmed; never give a date while a blocking dependency is open. -->

## 11. Client responsibilities
<!-- fixed -->
The Client shall:

1. Give accurate business requirements, rules and decisions, in writing.
2. Provide the data, documents and samples listed in the client input checklist (Section 36).
3. Answer NeuralBridge's questions within {client_response_days} Working Days.
4. Provide the access needed to its systems, devices and third-party accounts.
5. Create and keep active, in its own name, the cloud, domain, SMS and other third-party accounts the Software needs, and pay those providers directly.
6. Make staff available for testing and training.
7. Obtain any consent its staff or customers must give, including consent for location recording where location is captured.
8. Check migrated data, financial figures and documents before they are relied on or issued.
9. Take its own accounting, tax and legal advice.
10. Name an authorised project representative.

## 12. NeuralBridge responsibilities
<!-- fixed -->
NeuralBridge shall:

1. Build the Software to the agreed scope in Schedule B, with reasonable skill and care.
2. Test the Software before handing it to the Client for acceptance.
3. Configure the agreed environment and assist with the agreed data migration.
4. Provide the agreed training and support the pilot and Go-Live described in Section 8.
5. Keep a written record of material Client decisions.
6. Fix Defects during the warranty period under Section 26.
7. Protect Client Data and Confidential Information.
8. Provide the handover materials described in Section 20.

## 13. Project representatives and decision record

<!-- A table naming each Party's representative (name, designation, email) from the register; missing names are [TO CONFIRM]. Then: material decisions on scope, workflow, technical requirements or acceptance are recorded in writing; email is sufficient; a requirement does not change because of a verbal discussion unless confirmed in writing. -->

## 14. Client delays and dependencies
<!-- fixed -->
Where NeuralBridge needs an input, decision, access or approval from the Client and it is not received within {client_response_days} Working Days of the written request, every affected date moves by at least the length of the delay. Work that does not depend on the missing input continues. NeuralBridge shall tell the Client in writing as soon as it becomes aware that a date is expected to move.

## 15. Change control
<!-- fixed -->
1. Either Party may request a change in writing.
2. NeuralBridge shall assess the request in writing, stating its effect on scope, timeline and fees.
3. A Change Request takes effect only after written approval by the Client's authorised representative. Email approval is sufficient.
4. While a request is being assessed, work continues against the requirements already agreed. Nothing is changed or reworked on the strength of a request alone.
5. NeuralBridge is not required to perform work outside the agreed scope without an approved Change Request.
6. Correcting a Defect is not a Change Request.

## 16. Testing and acceptance
<!-- fixed -->
1. NeuralBridge shall hand over each Stage for Client testing against its acceptance tests in Schedule B.
2. The Client has {acceptance_period_days} Working Days to test each Stage and give a written list of Defects.
3. NeuralBridge shall fix valid Defects and hand the affected functions back for re-testing of those functions only.
4. A Stage is accepted on the earliest of: (a) the Client signing an acceptance certificate; (b) the testing period ending without a written list of Defects; or (c) the Client using that Stage for its day-to-day business.
5. Minor issues that do not stop normal business use do not prevent Acceptance. They are handled under the warranty in Section 26.

## 17. Defects and changes
<!-- fixed -->
A Defect is delivered work that fails a requirement or acceptance test written in Schedule B or in an approved Change Request. NeuralBridge corrects Defects at its own cost. A change is a requirement that differs from what is written; it is handled under Section 15. Only the written record decides which applies. Where an answer given by the Client in writing is later changed after it has been used in the work, that is a change.

## 18. Fees, invoicing and suspension
<!-- fixed -->
1. All fees, the advance, the payment for each Stage and any rates for Change Requests are set out in Schedule A. No fee is payable except as stated in Schedule A or an approved Change Request.
2. NeuralBridge shall invoice as set out in Schedule A. Invoices are due within {payment_due_days} days of the invoice date.
3. If an invoice remains unpaid {suspension_after_days} days after its due date, NeuralBridge may pause work after giving written notice. Affected dates move by at least the length of the pause.
4. Third-party charges (cloud, domain, SMS and similar services) are paid by the Client directly to the provider and are not part of NeuralBridge's fees.

## 19. Intellectual property
<!-- fixed -->
1. Client Data, and the Client's trademarks, logos, documents and pre-existing materials, remain the Client's property.
2. NeuralBridge keeps ownership of its pre-existing frameworks, libraries, utilities, templates, methods, know-how, reusable code and general-purpose technology.
3. Project-specific source code: the option selected below applies.
   - Option A, Client ownership: once all fees due under Schedule A for the relevant work have been paid, the Client owns the source code and deliverables created specifically for the Client, excluding NeuralBridge's pre-existing materials and subject to third-party and open-source licences. NeuralBridge grants the Client a permanent licence to use any NeuralBridge pre-existing material included in the deliverables, for the Client's own business.
   - Option B, NeuralBridge licence: NeuralBridge keeps ownership of the Software and, once all fees due under Schedule A for the relevant work have been paid, grants the Client a permanent, non-exclusive, non-transferable licence to use, copy and modify it for the Client's own business.
   - Selected option: {ip_ownership_option}
4. NeuralBridge shall not use Client Data or anything that identifies the Client in other work.
5. Open-source and third-party components remain under their own licences.

## 20. Source code and handover
<!-- fixed -->
Subject to Section 19 and payment of the fees due, NeuralBridge shall hand over the agreed materials, which may include source code, database scripts, configuration information, deployment notes, technical documentation and a data export. Credentials for third-party accounts registered in the Client's name remain under the Client's control and are never written into handover documents.

## 21. Cloud accounts and third-party services
<!-- fixed -->
1. The Software is deployed on accounts created in the Client's name wherever reasonably practicable. The Client owns and controls those accounts.
2. NeuralBridge receives the access it needs to build, configure and support the Software. The Client may remove that access, subject to any support it has asked NeuralBridge to provide.
3. The Software may depend on third-party services such as cloud providers, SMS providers, messaging services, accounting software, email services, internet services, devices and open-source software. These remain subject to their own terms, prices, availability and changes. NeuralBridge is not responsible for their failures or changes outside its reasonable control.

## 22. Data protection
<!-- fixed -->
1. The Client decides the purposes for which Client Data is processed. NeuralBridge processes Client Data only to provide the agreed services and on the Client's lawful instructions.
2. Each Party shall comply with the data-protection law that applies to it, including the Digital Personal Data Protection Act, 2023 and its rules, to the extent applicable.
3. The Client shall give the notices and obtain the consents the law requires, including consent from staff before their location is recorded.

## 23. Security and incident notification
<!-- fixed -->
1. NeuralBridge shall use reasonable safeguards, including restricted access, secure credentials, additional authentication for privileged accounts, database access controls, private storage for photos and documents, and access logging.
2. The Client is responsible for the security of credentials and accounts under its control.
3. If NeuralBridge becomes aware of unauthorised access to Client Data in systems under its control, it shall notify the Client within {incident_notice_hours} hours of becoming aware, with the information then available: what happened, which systems and data may be affected, when it is believed to have happened, what has been done to contain it, and recommended next steps.

## 24. Backups and data export
<!-- fixed -->
1. Daily backups shall be configured where the selected cloud service supports them. Backups depend on the Client keeping that service active.
2. A restore test shall be carried out before Go-Live if it is included in Schedule B.
3. On termination the Client may request a full export of Client Data. After the agreed handover, NeuralBridge shall delete the Client Data it holds, except where the law requires it to keep a copy.

## 25. Confidentiality
<!-- fixed -->
1. Each Party shall keep the other's confidential business information confidential, use it only for this Agreement, and share it only with people who need it and are bound to keep it confidential.
2. This does not apply to information that is public without breach, was already lawfully known, is independently developed, is lawfully received from someone else, or must be disclosed by law.
3. This obligation continues for {confidentiality_years} years after this Agreement ends, and longer for information the law protects as a trade secret.

## 26. Warranty
<!-- fixed -->
1. For {warranty_days} days from Go-Live, NeuralBridge shall fix Defects reported in writing within that period.
2. The warranty does not cover: changes made by anyone other than NeuralBridge; use outside the agreed scope; incorrect data entered by users; Client-side configuration; failures of cloud, SMS, internet, devices or other third-party systems; third-party changes; changes in law; unsupported environments; or new requirements.

## 27. Support after warranty
<!-- fixed -->
Support after the warranty period is not included unless the Parties sign a separate support agreement. Any support agreement covers maintenance and troubleshooting and does not include new development unless it says so.

## 28. Accounting, tax and legal responsibility
<!-- fixed -->
The Client makes all accounting, tax and legal decisions with its own advisers, including tax rates, tax codes, invoice requirements and wording, statutory e-invoicing and e-filing, accounting treatment and statutory reporting. NeuralBridge configures the Software according to the Client's written instructions and does not give tax, accounting or legal advice.

## 29. Limitation of liability
<!-- fixed -->
1. Neither Party is liable for indirect, incidental, special or consequential loss, or for loss of profit or business, to the extent the law allows.
2. NeuralBridge's total liability under or in connection with this Agreement is limited to {liability_cap}.
3. NeuralBridge is not liable for tax, accounting or legal consequences of settings, figures, data or documents approved, entered or issued by the Client or its advisers.
4. Nothing in this Agreement limits liability that cannot lawfully be limited, including liability for fraud.

## 30. Termination
<!-- fixed -->
1. Either Party may end this Agreement by giving {termination_notice_days} days' written notice.
2. Either Party may end this Agreement if the other commits a material breach and does not remedy it within {cure_period_days} days of written notice.
3. On termination: the Client pays for all work completed and accepted, and for work in progress up to the termination date as set out in Schedule A; NeuralBridge hands over the completed work it has been paid for; Client Data is exported under Section 24; confidential information is returned or deleted; and access is transferred.
4. Sections on intellectual property, Client Data, confidentiality, liability, fees owed and disputes continue after termination.

## 31. Force majeure
<!-- fixed -->
Neither Party is responsible for delay caused by events beyond its reasonable control, such as natural disasters, epidemics, government orders, war, civil disturbance, or widespread telecom, internet, power or cloud-provider failures. The affected Party shall tell the other as soon as practicable and take reasonable steps to limit the effect.

## 32. Notices

<!-- Formal notice details for each Party: email and postal address. Use the register for the client; use the NeuralBridge details for NeuralBridge (postal address is [TO CONFIRM] unless in the register). Then: routine project communication may use the agreed channels. -->

## 33. Dispute resolution and governing law
<!-- fixed -->
1. The Parties shall first try to settle any dispute by good-faith discussion between their representatives, meeting within fifteen days of written notice of the dispute.
2. If it is not settled, it shall be referred to a sole arbitrator appointed by agreement under the Arbitration and Conciliation Act, 1996. The seat of arbitration is {arbitration_seat}. The language is English.
3. This Agreement is governed by the laws of India. Subject to the arbitration clause, the courts at {arbitration_seat} have jurisdiction.

## 34. General terms
<!-- fixed -->
1. NeuralBridge is an independent contractor. Nothing in this Agreement creates employment, partnership, joint venture or agency.
2. Neither Party may assign this Agreement without the other's written consent. NeuralBridge may use contractors for parts of the work and remains responsible for their work.
3. This Agreement is the entire agreement for this engagement and replaces earlier discussions on the same subject where they conflict.
4. Amendments to this document must be in writing and signed by both Parties. Scope changes may also be approved through Section 15.
5. If a provision is invalid, the rest continues to apply.
6. Not enforcing a provision once does not waive it.
7. This Agreement may be signed electronically and in counterparts where the law allows.

## 35. Open decisions

<!-- A table: No. | Decision needed | Owner | Status. One row per open decision (OD) entry in the register, citing its ID. Closed decisions show the recorded decision. Owner is "Client" unless the register entry names another owner. Never fill in a decision the client has not made. -->

## 36. Client input checklist

<!-- A checklist grouped by: business information, accounting information, technical information, legal and privacy information. Each item from the dependency (DEP) entries in the register or the source material, with what it blocks. -->

## 37. Document control

<!-- A table: Item | Details. Rows: Project, Release, Client, Service provider, Agreement version {agreement_version}, Client representative, NeuralBridge representative, Acceptance period ({acceptance_period_days} Working Days), Warranty ({warranty_days} days from Go-Live), Place of execution. Missing values are [TO CONFIRM]. -->

## Signatures
<!-- fixed -->
By signing, the Parties confirm they have read and agree to this Agreement, Schedule A and Schedule B.

**For the Client**

Name: ______________________ Designation: ______________________

Signature: ______________________ Date: ______________________

**For NeuralBridge**

Name: ______________________ Designation: Proprietor

Signature: ______________________ Date: ______________________

**Witnesses**

1. Name and address: ______________________ Signature: ______________

2. Name and address: ______________________ Signature: ______________
