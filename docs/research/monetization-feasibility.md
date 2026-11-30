# PayDirt monetization feasibility

**TL;DR:** 41/100 with low confidence. Test payment and independent setup with Android households that already self-host before investing in a store release. At $20 per sale, 100 annual sales support about 50 owner-hours in year one, including release work.

**Assessment date:** 2026-11-30

## Solo side-income target

Clear $30 per owner-hour in pre-tax profit, with ongoing work ideally a few hours per month. This is the skill default. No revenue target, time estimate, or observed sales volume was supplied. The assessment assumes the [existing Android trial scope](../plans/monetization-trial.md): user-owned PocketBase, Family Link disabled in public builds, manual screen-time grants, and a free sideload trial before charging. The [roadmap](../../ROADMAP.md) records public monetization work as deferred.

| Factor | Weight | Rating | Points | Evidence |
|---|---:|---:|---:|---|
| Buyer demand | 25 | 2/4 | 12.50 | The owner's household uses chore approvals and reward banking, and other family products address this workflow, but outside PayDirt retention is unmeasured. |
| Willingness to pay | 25 | 1/4 | 6.25 | [BusyKid](https://busykid.com/busykid-features/) lists $4/month for a bundle with a debit card, while [ChoreQuest](https://chorequest.co.uk/) offers free self-hosted family chores and rewards. No comparable PayDirt payment is documented. |
| Buyer access | 20 | 2/4 | 10.00 | The [Umbrel App Store](https://github.com/getumbrel/umbrel-apps) accepts submissions and can reach self-hosters, but PayDirt has no measured channel for reaching Android parents who already run a server. |
| Unit economics | 20 | 2/4 | 10.00 | User-owned infrastructure keeps direct hosting costs low, and the sensitivity model allows about 50 first-year hours at 100 sales, with volume and labor still unknown. |
| Solo operating fit | 10 | 1/4 | 2.50 | The trial plan identifies runtime pairing, transport security, and store-build work, while setup and support time for outside households remain unmeasured. |
| **Total** | **100** | | **41.25 → 41** | |

**Confidence: Low.** The binding constraint is attracting enough paying self-hosting households that can get through setup with little help. Native Android use, parent approvals, reward banking, and manual screen-time redemption give parents a concrete workflow to evaluate. Their value over free alternatives remains an inference.

## Economics

The repo plan records a $12–20 founder price hypothesis. This model uses $20 per household for the paid Play build, a 15% service fee if enrolled and eligible, a conservative refund reserve of 3% of gross, $100/year for other cash expenses, and $25 for first-year Play Console registration. Assume $0 developer-funded backend hosting and $0 paid acquisition, with organic acquisition time counted as owner labor. Refunds, overhead, and sales volume are scenario inputs. One-time sales require new buyers each year, so subscription churn does not apply. [Google Play service fees](https://support.google.com/googleplay/android-developer/answer/112622?hl=en-en), [Play Console registration](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en).

| New sales per year | Gross revenue | Year-one pre-tax profit before owner labor | Year-one max owner-hours | Later annual pre-tax profit before owner labor | Later max owner-hours/year |
|---:|---:|---:|---:|---:|---:|
| 30 | $600 | $367 | 12.2 | $392 | 13.1 |
| 100 | $2,000 | $1,515 | 50.5 | $1,540 | 51.3 |
| 250 | $5,000 | $3,975 | 132.5 | $4,000 | 133.3 |

Each sale contributes $16.40 after the fee and refund reserve. At 100 sales, 15 minutes of support per sale uses 25 hours, leaving 25.5 hours in year one for setup and release work, recruitment, maintenance, and administration. Later years leave 26.3 hours for recurring work beyond that support. One hour per sale would fail the floor before other labor. Actual hourly return is unknown. Track one-time release preparation separately from recurring costs, including free-sideload support. Add any material cash costs and labor omitted by the assumptions before using the model as a launch decision.

## Cheapest validation

Show a short chore-to-redemption demo and the actual setup requirements to 15 qualified Android parents outside the immediate circle who already self-host. Offer a four-week sideload trial and state the $20 one-time price for the follow-on paid build. Cap this initial recruitment test at four owner-hours and $0. Proceed to estimate pilot prep only if at least five agree to install under those terms. These signups measure channel access, not payment.

Once the [public-build prerequisites](../plans/monetization-trial.md#public-build-blockers-code-review-2026-11-24) are cleared, keep the pilot free and offer an actual $20 purchase once the paid build is available. Track independent setup, week-four household use, payments, and support via parent check-ins. Proposed continuation gate: at least 8 of 15 households set up unaided, at least 5 complete a chore approval or redemption in week four, at least 3 make a real purchase, and median owner support stays at or below 15 minutes per enrolled household. Cap pilot operation at eight owner-hours and $50 cash, excluding release prep, which needs its own estimate. Record the full support burden and acquisition time before extrapolating. If the paid build uses a qualifying new personal Play account, a separate closed Play test needs at least 12 continuously opted-in testers for 14 days. Sideload participation alone cannot meet that gate. [Google Play closed testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465).

The strongest evidence that would raise the score is repeatable $20 purchases from independently onboarded households acquired through a channel with measured recruitment and support hours.

## Assessment history

- 2026-11-30, solo side income at $30 per owner-hour, **41/100 (low confidence)**. Initial assessment. Confirmed free competition and a plausible distribution channel. Proposed a capped recruitment test before release prep and a payment gate after the free trial.
