# Pitch preparation

For a technical VC demo walkthrough. Draft written 18 December 2026; updated 20 December 2026 with confirmed decisions.

## The sentence

> See what was publicly knowable about a New Zealand startup at the time it raised, how comparable companies actually fared, and, on simulated portfolios, what that could mean for reserves, with every claim sourced and every unknown shown.

## Three-minute demo script

Open the local build first; keep the hosted link as backup. Say the badge out loud each time you change view.

| Time | Do | Say |
| --- | --- | --- |
| 0:00 | Open **Companies**. | "Every number here has a badge. This one is REAL, AI-checked: a dated public source, checked by tooling, with human review still pending. I'll say what that means in a moment." |
| 0:20 | Pick [showcase company]. Point at the dated timeline and one source chip. | "Each event has a date, a source, and a note on whether we can prove the source existed then." |
| 0:50 | Move the playback date back. | "Nothing after this date is used. This is what was knowable then." |
| 1:15 | Open **Cohort**. | "55 NZ seed companies. 2 have a verified Series A within 36 months. 33 are unknown and 10 are lost to follow-up. The gate needs 150 and 30, so I do not show forecasts for real companies." |
| 1:45 | Open **Portfolio**. Point at the SIMULATED badge. | "This part is invented companies, so you can see what the method would do with your data. The recovery check shows how well the engine finds a known simulated answer. The 90% ranges cover it only 75 to 86% of the time with 32 peers, so they are too narrow. None of this shows it forecasts real companies." |
| 2:15 | Open the reserve rollup. | "Reserves compared on the same simulated draws. On fresh draws the optimised split beats an equal split, but is practically no better than backing the highest-odds companies. All under the model's own assumptions." |
| 2:40 | Open **Method**. | "What is real, what is simulated, what is assumed, what was tested." |
| 2:55 | Stop. | Ask the questions below. |

## Ten hard questions

Answers use only what is true today. Do not improve them on the day.

1. **Why only 2 outcomes?** Because the cohort is 55 companies and most outcomes are not publicly confirmed: 33 are unknown and 10 lost to follow-up. 2 is the verified count, not a measured rate. That is why the gate is locked and no real-company forecast is shown.
2. **Why synthetic KPIs?** Real portfolio KPIs are private. The Portfolio views run the method on invented companies so the interface and engine can be demonstrated. Everything there is badged SIMULATED, and no real company appears in it.
3. **Does it predict anything?** Not yet, and the app says so. The recovery check on simulated data shows how well the engine finds a known answer, not whether it forecasts real companies. A fair test needs the real cohort to pass its gate and a held-out period.
4. **What would you change with our data?** Import your portfolio as a CSV. It stays in the browser and is scored against the invented peers, so the results are still simulated and no reserve signal is shown. The useful next step is to check whether the peer matching holds up on holdings we know.
5. **Who checked the facts?** Automated tooling, and so far no named human. 0 of the 72 strict fields have a logged human review. [If the author review of the showcase set is done by then, say exactly that: "author review", dated.]
6. **Is this legal to publish?** Facts and their sources only, no verdicts or likelihoods about named companies. No, a lawyer has not reviewed it yet. A "Suggest a correction" route exists and founders can be offered a preview.
7. **Are these your portfolio companies?** I make no claim about your investments. [Only say a company is in the portfolio if your own site lists it.]
8. **How do you stop look-ahead bias?** Each fact has a date. The playback view and the scoring only use facts whose source was available by the cut-off. 44 of the 106 dated facts have no witness proving when the source was available, and that is shown.
9. **Why not use a language model to forecast?** The point is auditable evidence, not a score. A model could help find sources later. A forecast with no checkable basis is the thing this project is trying to avoid.
10. **What is the business case?** Not a product today. The most credible first use is an evidence-checking tool for analysts; a reserve-discussion simulator is second.

## Questions to ask them

- What data do you wish you had when deciding on a follow-on?
- How do you track follow-on decisions today?
- May named companies stay in the demo?
- Would someone review corrections for the showcase set?

## One page: what I would build with your data

[Draft. Edit after the meeting date and showcase list are known.]

1. **Import** a portfolio in the browser (no upload to any server): company, stage, ARR by month, round dates, reserves.
2. **Check peers**: show which comparable companies the method picks for each holding and why, so partners can say "that peer is wrong".
3. **Reserve what-ifs**: re-run the reserve rollup on the real holdings with the same simulated draws, and show how sensitive it is to the assumptions.
4. **Show uncertainty first**: wide ranges and "not enough evidence" stay visible.

What it would not do: tell you which company to back.

## Meeting-day checklist

- [ ] Local build runs offline on the laptop you will bring.
- [ ] Hosted link opens on a second device.
- [ ] 90-second recording saved locally.
- [ ] One-page PDF: the sentence, three screenshots, the real-versus-simulated table.
- [ ] Feedback note template ready: [docs/USER_FEEDBACK.md](USER_FEEDBACK.md).
