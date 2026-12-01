# Subscription business baseline

Prepared by Codex, 2 October 2026. This records the current business direction approved by Suraj: one shared platform with three subscription products, Supabase authentication and deferred AR.

The [fixed-period pilot policies v1](PILOT_POLICIES.md) records the owner's 14 October policy delegation and resulting contract, manual receipt, refund/correction, authority and grievance controls. These implementation decisions preserve old purchases and mandatory remedies; qualified policy review and production release gates remain open.

| Product | Initial buyer | Outcome to validate |
| --- | --- | --- |
| MessMaster | Independent hostel/PG mess operator | Reliable meal counts, explainable entitlement/dues and easier renewals |
| DineMaster | Independent café or restaurant | Orders reach the kitchen, service progresses and payments reconcile |
| StayServe | Hotel with in-house food service | Verified guest orders reach staff and charges reconcile before checkout |

Launch one complete MessMaster workflow with a bounded operator pilot before expanding sales. Shared infrastructure does not give every business every operational feature. Each product includes the execution tools needed for its own transactions; buying StayServe alone must be sufficient to fulfil its food orders.

On 7 October 2026 Suraj approved **fixed-period MessMaster as the first pilot scope, with DineMaster and StayServe as previews**, and `survecompany9011@gmail.com` as the public demo-enquiry address. This is not a full M1 release or authorization to waive foundation/security/financial gates. See [demo and release scope](../operations/CLIENT_DEMO_AND_RELEASE.md). Final prices, legal terms and support commitments are still unapproved; the website no longer presents old free-forever/unlimited plans as offers.

The complete buyer qualification, researched comparisons, pricing hypotheses, growth metrics and decision register are in [SRS sections 1, 5, 10 and 16](../requirements/HOSPITALITYOS_SRS.md). Avoid copying prices into competing documents; the runtime catalogue lives in `packages/product-catalogue/products.json`, and its terms must be validated before selling.

Measure customer value through avoided waste, administrative time, reliable settlement and profitable repeat business. Track subscription revenue independently of merchant meal sales. Validate price, acquisition cost, support effort and renewals with real operators; revenue scenarios are not profit guarantees.

The [8 October implementation completion plan](../implementation/README.md) translates this direction and all SRS requirements into ordered work packages, while preserving the first-pilot boundary. Its [release gates](../implementation/RELEASE_GATES.md) define when a scoped product may be declared ready for sale; they do not approve new prices or business policies.

Initial validation: approximately 15 operator interviews, five observed service/closing sessions and 3–5 similar pilot customers. First commercial milestone: ten paying customers renewing for three billing cycles. Outreach, publishing and customer agreements remain separate actions authorized by Suraj.

Public contact update, 18 October 2026: Suraj replaced the earlier enquiry address with **survecompany@gmail.com**. Use this address in current public pages, deployment settings and acceptance checks.
