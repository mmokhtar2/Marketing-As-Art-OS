# C4 — Fine-tuning: product feature or contract deliverable

**Decision needed.** Whether model fine-tuning is something the product does for a plan, or something scoped and delivered per Enterprise contract.

## Facts

- T06 changed the Enterprise card in `Frontend/lib/plans.ts` and `landing.html` to mark single sign-on and model fine-tuning as "scoped per contract".
- Live landing page on 11 October 2026: the Enterprise card says "Governed deployment with fine-tuning on your data." and "NeMo fine-tuning (scoped per contract)". The first sentence carries no qualifier.
- `plans.py` has no fine-tuning feature key and no fine-tuning capability flag. No proof file describes a fine-tuning pipeline.
- The live privacy policy says: "We do not use your data or your connected-platform data to train generalised AI models." Fine-tuning a customer-specific model on that customer's data is not excluded by that sentence, but it is not described either.
- Enterprise price in `plans.py`: $5,000 to $15,000+ per month, quoted by sales.

## Options

| Option | What it means | Cost | Risk |
|---|---|---|---|
| A. Contract deliverable | Stays "scoped per contract". Each Enterprise deal has a statement of work: data, model, acceptance test, price, hosting | No build now. Delivery cost per deal | Sales must not present it as a ready feature. The unqualified landing sentence should be aligned |
| B. Product feature | Build a repeatable pipeline: data intake, training job, evaluation, deployment, per-customer isolation | Large build, GPU cost, ongoing operations. No estimate exists | Promised before it exists; privacy and data-processing terms must be rewritten |
| C. Remove the claim | Take fine-tuning off the Enterprise card until a first delivery is done | None | Weaker Enterprise pitch |

## Unknown

- Whether any customer or prospect has asked for it, and what they expect to receive. [CONFIRM]
- Which provider would run the training and where the tuned model would be hosted. Not in the code.
- Cost of one fine-tuning run. Not measured.
- Whether existing partner programmes impose conditions on describing it. [CONFIRM]

## Recommendation (suggestion)

Option A. It matches what the code can back today and what T06 already wrote. Align the remaining landing sentence with it, and add a short data-processing addendum template for Enterprise contracts (lawyer).
