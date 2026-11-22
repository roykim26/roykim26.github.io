---
title: "bus factor = 1: Nvidia's real moat was never Jensen Huang"
description: "Nvidia lost about $500 billion in market value on a resignation notice, then posted its best quarter ever. What the market sold was never the hardware."
pubDate: 2026-11-22
tags: ["nvidia", "key-person-risk", "org-design", "bus-factor"]
featured: false
draft: false
cover: "/images/bus-factor-1/fig1-cover-en.png"
coverAlt: "Cover: bus factor = 1"
---

<figure>
  <img src="/images/bus-factor-1/fig1-cover-en.png" alt="Cover: bus factor = 1" width="3200" height="1800" />
  <figcaption>Cover: bus factor = 1</figcaption>
</figure>

---

## 0. The best quarter in company history, and it still didn't hold the stock

On November 12, before the US market opened, Nvidia published a notice. Jensen Huang resigned as president, CEO, and director, effective immediately.

Colette Kress took over as interim CEO. She is 59, joined Nvidia in 2013, and did finance stints at Microsoft, Cisco, and Texas Instruments before that. The board launched a search, looking both inside and outside the company.

The stock opened down 13%. Roughly $500 billion of market value was gone, and Nvidia fell below a $4 trillion valuation for the first time since July 2024. It did not recover over the following days; five trading sessions later the cumulative decline was still above 13%.

Six days later, Nvidia reported earnings. Fiscal 2027 Q3: $115.8 billion in revenue, more than double the prior year. Data center at $107.6 billion, 93% of total. GAAP net income of $65.287 billion. Guidance of $130 billion for the next quarter. The best quarter in the company's history.

The stock jumped more than 4% after hours. By the close on November 18, it was down 2.9%.

The market clearly did not think that quarter belonged to the next CEO.

The notice gives the reason for his departure as conduct inconsistent with the company's code of business conduct. I will go no further than that. I am not going to unpack it; it is neither something this essay can handle nor something the reader needs.

I want to talk about a different question. When a company's value concentrates in one person, how does that concentration grow? Is it an asset or a liability? And if you are not Nvidia, can you pay down part of that debt early?

---

## 1. Taking the name apart

"Moat" gets used too loosely. It makes it sound like Nvidia has one wall. There are at least three layers, and they are not equally inheritable.

The three-layer split below is my own device, built to make the argument legible. In reality the layers interlock and the boundaries are fuzzy. The point of cutting them apart is that you can then see which layer the market is panicking about, and how thick that layer is.

<figure>
  <img src="/images/bus-factor-1/fig2-moat-layers-en.png" alt="Figure 1: Three layers of moat, only one of them is a person" width="3200" height="2000" loading="lazy" />
  <figcaption>Figure 1: Three layers of moat, only one of them is a person</figcaption>
</figure>

**The hardware layer: CUDA, NVLink and rack-scale systems, TSMC capacity.**

This layer is written into code, racks, and contracts. CUDA is more than a decade of developer mindshare and tooling; the switching cost is not the API, it is the people. Rack-scale designs like NVL72 turned "selling chips" into "selling systems," and what customers buy is a topology that has already been validated. TSMC's leading-edge capacity is held through long-term prepayments and capacity reservations. This layer does not need Jensen Huang in the room every day. It has settled into codebases, patents, supply agreements, and customer selection habits.

One detail is worth a look. Vera Rubin NVL72 and the Vera CPU shipped in volume in Q3, one of the fastest ramps in company history, and they are already running at CoreWeave, Google Cloud, Azure, Oracle Cloud, and Nebius. A brand-new architecture hitting volume inside a generational transition window, and being picked up by five cloud providers at once, is not something one person's sign-off produces. What produced it was an engineering organization and a supply chain already running as a system.

**The software layer: the full stack, and the "AI factory" delivery methodology.**

At GTC Berlin this year he described AI as a five-layer cake: energy, chips and systems, models, applications, ecosystem. His line was that to be part of the AI economy you cannot just be a consumer of AI, you have to be a producer of it. He put a number on it too: a 1 GW AI factory costs about $50 billion.

It sounds like evangelism. It is a deliverable methodology: how a customer plans power, designs the facility, estimates TCO, and sequences expansion. Methodology can be written into documents, turned into sales playbooks, and handed to consulting partners. This layer is inheritable too.

**The people layer: technical judgment, the policy network, the ability to hold a room.**

This layer is not inheritable.

He held about 3.58% of the company. That stake does not buy control. The control came from three things: the judgment to bet on CUDA when almost nobody believed in accelerated computing; a network that spans both Silicon Valley and Washington; and the ability to make a product keynote feel like a concert. At peak, 60 executives reported directly to him.

Multiple outlets quoted the same line: "Jensen Huang is Nvidia, and Nvidia is Jensen Huang."

Moody's cut its outlook from positive to stable, citing governance concerns and saying his exit "creates uncertainty around the company's business strategy and financial policy." Read through my three-layer frame, what Moody's marked down is the people layer. It did not touch hardware or software. That is my classification, not Moody's language. Moody's said "uncertainty" and did not specify a layer.

Here is where I get stuck. If the people layer is thin, why would the market take $500 billion off? And if the people layer is thick enough to be irreplaceable, then what the market sold was that irreplaceability itself, which has nothing to do with thin or thick. Those two readings lead somewhere very different. I take it up in section 3, because whether this essay holds together depends on that section.

---

## 2. bus factor = 1

Software engineering has a term for this: bus factor. How many people on the team could be hit by a bus before the project stops? A bus factor of 1 means one person going down takes everything with them.

Strictly speaking, Nvidia's bus factor is not 1. It has more than 30,000 employees, a full executive team, and a CFO who stepped into the seat the day the notice went out. That matters, because it means this is not a company that cannot run without one person.

I am borrowing the term for something much narrower: **only one person can make the judgment calls this company depends on.** Execution has depth. Judgment does not. Organizations routinely blur those two together, and their risk profiles have almost nothing in common.

<figure>
  <img src="/images/bus-factor-1/fig3-single-point-en.png" alt="Figure 2: Everything wired to one instance, versus a swappable slot" width="3200" height="1800" loading="lazy" />
  <figcaption>Figure 2: Everything wired to one instance, versus a swappable slot</figcaption>
</figure>

### 2.1 A high-coupling design

Treat the company as a system, and "the founder is the architecture" describes a textbook high-coupling design.

Every call goes straight to one global singleton: 60 executives reporting directly, no layers in between. Information moves fast, but every request has to pass through the same instance. No load balancing, because no second person was ever authorized to make the key decisions. No fallback path, which is why the interim CEO appeared after the fact. And no interface isolation, because external commitments, internal allocation, and technology bets all hang off one person's judgment.

In code we would label that technical debt without hesitating. In an organization, it is called succession.

### 2.2 The counterintuitive part: in a growth phase, it is an asset

Most "org design lessons" get this wrong.

High coupling is not a design failure. At a certain stage it is the optimal design. When a company is compounding fast, the market moves faster than process and opportunity windows are shorter than meeting cycles. A single point that can decide on the spot, and decide correctly, is worth more than ten layers of approval.

The CUDA bet, the shift to rack-scale, the transformation from chip vendor to AI factory supplier: what these decisions share is that none of them looked like the financially optimal move at the time. Committee structures are good at vetoing that kind of decision. They are bad at making it. That is my judgment and I cannot prove it, but it is at least consistent with the outcome.

So the question is not whether a company should have a dominant figure.

The question is whether you built a slot that figure can be pulled out of.

The debt carries no interest during the growth phase. It may even look like an asset, precisely because the efficiency is real. It gets called in at two moments: when the person leaves, or when the company has to shift from one person's judgment to a group's judgment. Those two moments tend to arrive together.

---

## 3. How the panic traveled

Back to the question from section 1: why would the market take $500 billion off?

My answer is isolation. What the market sold was the missing buffer between the people layer and everything underneath it.

Those two readings sound similar and point in opposite directions. If the people layer is thin, the market is discounting future growth. If the people layer is thick but unisolated, the market is discounting the chance that any single misjudgment lands directly on hardware and software. The second is more expensive, because it turns "what is this company worth" into "how many more years does this person's judgment hold up."

That explanation has an obvious counterexample, and I should state it. If the market were really worried about missing isolation, then the CFO stepping in the same day, the board launching a search, the Heidrick & Struggles engagement, all of those moves are exactly how you build isolation. They should have calmed things down. They did not. Five sessions later the stock was still sliding.

So the more likely reading is that the market does not believe those moves close the gap on any relevant timeline. Or, more simply, that the market did not know what it was pricing and marked down uncertainty first, planning to look again later. I cannot falsify either reading. I lean toward the first, and that is only a lean.

The chain is worth walking link by link. It shows how key-person risk escapes the company and becomes a pricing problem for the entire supply chain.

<figure>
  <img src="/images/bus-factor-1/fig4-contagion-chain-en.png" alt="Figure 3: How key-person risk travels down the chain" width="3200" height="1800" loading="lazy" />
  <figcaption>Figure 3: How key-person risk travels down the chain</figcaption>
</figure>

**Link one, the CEO change.** Announced November 12, effective immediately. That immediacy matters more than who left. Effective immediately means there was no handover window.

**Link two, analysts cut.** Bernstein moved from outperform to market perform and halved its price target from $400 to $200. Baird, Citi, Morgan Stanley, and Bank of America followed with downgrades or removals from preferred lists. The halving is the interesting part. Current-quarter numbers were not what moved. What moved was confidence that the growth rate holds for the next few years.

**Link three, the outlook.** Moody's moved from positive to stable.

**Link four, neoclouds under pressure.** AI infrastructure valuations lean hard on one premise: Nvidia keeps shipping and keeps iterating. Shake the premise and the whole chain reprices.

**Link five, financing tightens.** This link is the clearest. Nvidia tightened its supply chain financing terms: no data center guarantees during the construction phase, guarantees starting only once a facility is ready; guarantees voided automatically if construction slips; support for neoclouds now described as selective and more prudent, reviewed deal by deal.

In engineering terms: what used to be a verbal commitment now requires a verifiable contract. An internal personnel event ended up raising the cost of capital for outside partners.

External variables are stacking on top. The US Commerce Department's BIS issued an interim final rule on restricting remote access to advanced semiconductors, proposing to extend controls from physical chip exports to compute delivered remotely from overseas data centers. And the $130 billion Q4 guidance excludes China data center revenue to begin with.

That is the real cost of key-person risk. It does not show up on the income statement. It shows up in the extra discount other people apply when they price you.

---

## 4. What they are running is a refactor

Set the emotion aside and look at the moves. What Nvidia's board has done over ten days reads like a standard system refactor: stop the bleeding, decouple, then restore the contract.

| What they did | The engineering equivalent |
| --- | --- |
| CFO becomes interim CEO | Ship a fallback path first, keep the service up |
| Board and Heidrick & Struggles run parallel searches; the chair says he has no intention of reinstating him, "as fast as possible but never rushed" | Settle the interface contract before picking an implementation |
| Annual performance reviews moved from March to December, with raises and equity landing at that date | Stabilize the critical dependency, prevent cascading failure |
| Financing guarantees shift from verbal commitment to verifiable conditions | Make the implicit contract explicit |
| Staff letter to executives and the board, a petition past 130,000 signatures, Musk saying publicly that he signed | Dependents are raising alerts |

I hesitated on that last row. A petition past 130,000 signatures, an internal technical director writing to executives and the board, warnings that not reinstating him could drive away "irreplaceable talent." Reading that as dependents raising alerts may be me overreading. It could simply be affection.

One detail makes the alert reading hold up better. At the first all-hands on November 18, Kress opened with "let's look forward." At the same time, the company pulled annual reviews forward from March to December, with raises and equity attached. Looking forward and locking people down happened simultaneously. An organization saying "don't look back" is often doing so precisely to prevent it.

Rumors about external candidates are circulating too: recruiters have approached Arm CEO Rene Haas, 64, who spent seven years at Nvidia. According to reports from Bloomberg and others, neither side has commented officially. Internally mentioned names include Ian Buck, VP for hyperscale and high-performance computing, who worked on the CUDA architecture, and Fisher, an executive with 32 years at the company. All of that is rumor at this point and should not carry any analytical weight.

The line worth keeping is this: the best succession plan is one that lets the company run once without you.

Not a deck locked in a safe. Running a full quarter, a product launch, a financing negotiation without you in the room. Once it has run, the slot exists.

---

## 5. Six questions

Bring it back to your own team. For each of these, write down an actual name. Where you cannot, that is the answer.

<figure>
  <img src="/images/bus-factor-1/fig5-checklist-en.png" alt="Figure 4: Six questions" width="2400" height="3600" loading="lazy" />
  <figcaption>Figure 4: Six questions</figcaption>
</figure>

**01 Which three modules can only one person change?**

"Who can change it" usually has five names. "Who is the only one who can change it" usually has one. Those are very different answers.

**02 Are decision rights written down, or does someone just decide?**

Who owns technology selection, who approves architecture changes, who commits to delivery dates. If there is a written owner, that is an interface contract. If the answer is "whatever so-and-so says," that is a hardcoded constant.

**03 If a core member takes two weeks off, does the project still run?**

It is the cheapest stress test available, and the cost is a two-week vacation. In most teams I have seen, few are willing to run it. Most people already know the answer and would rather not confirm it.

**04 Is there a doc that lets a newcomer take over the most important thing in one day?**

The most important thing, not the most tedious thing. Wherever the documentation stops is where the organization's replaceability ends.

**05 Are your commitments conditional, or personal favors?**

"Guarantees start once the facility is ready" is conditional. "Don't worry, we'll back you" is personal. The first one is inheritable. The second evaporates with the person.

**06 If you disappeared tomorrow, who could explain what you do within 24 hours?**

This one tests ownership of the narrative, not your successor. If the company's external story has exactly one outlet, that outlet is a single point.

If you cannot name a person for three or more of these, your bus factor is probably 1 too.

---

## 6. Apple's real luck

Newman, CEO of Futurum Group, has a line that gets quoted a lot:

> "In many ways, Jensen Huang is to Nvidia what Steve Jobs was to Apple. That doesn't mean they can't find a Tim Cook, but it will be a significant leadership transition."

That line usually gets read as reassurance: don't panic, Apple got through it too. It is a warning, and the warning points the opposite way from how most people read it.

Cook did not appear after Jobs left. He joined Apple from Compaq in March 1998 to run worldwide operations, became COO in October 2005, and covered for Jobs during both of Jobs' medical leaves, in 2004 and 2009. By the time Jobs formally handed over in August 2011, Cook had been running inside that system for thirteen years and had done the job twice under live fire.

So Apple's real luck was elsewhere: Jobs dug the slot while he was still there, and put someone in it to practice for thirteen years.

Nvidia welded its slot on the day of the announcement.

That analogy needs a discount too. Under Cook, Apple produced AirPods and the Watch, and services grew into a hundred-billion-dollar business. Those are real achievements. But no new category since has come close to the iPhone. Apple went from a product company to an operations company, and the valuation logic changed with it. Cook could hold the company together; he could not hold what Jobs could do. That is my view, not a settled verdict.

If that counts as success, it is a successful downgrade.

I am not offering that to comfort Nvidia, and I am not using it to scare anyone. It says something plainer: dig the slot early and the company survives. But the company that survives and the company that existed before may not be the same company.

Nvidia's situation is that the hardware and software layers are thick enough to survive a change at the top. The people layer is thick too, but unisolated, thick enough that the market needs $500 billion to reprice it.

The actual lesson here has little to do with Nvidia.

The maturity of a company shows in what happens when its weakest link is removed. How strong the strongest person is tells you nothing; that is an outcome. There is only one method: keep depositing individual capability into institutions, documents, processes, and contracts, until the day you are pulled out and the system just loses a process.

If your name were erased from the org chart tomorrow, would your team lose a person, or a system?

I do not have a standard answer. I only know that the later you start thinking about it, the fewer answers remain.

---

## Facts and sources

> All factual claims here come from public reporting and company disclosure. Figures are stated with their basis and date. The analysis is my own and **does not constitute investment advice**.

**Company disclosure and personnel**

- The November 12, 2026 resignation notice, CFO Colette Kress as interim CEO, and the board's search: company notice and mainstream financial coverage.
- Board chair Harvey Jones stating no intention to reinstate him, and the Heidrick & Struggles engagement ("as fast as possible but never rushed"): press reports.
- Rene Haas approached; Ian Buck and Fisher mentioned: per Bloomberg and other outlets, **neither side has commented officially**.
- The November 18 all-hands and the shift of annual reviews from March to December: press reports.
- Petition past 130,000 signatures, Musk saying he signed, the internal staff letter: press reports.
- Cook's timeline (joined Apple March 1998, COO October 14 2005, acting CEO in 2004 and 2009, CEO from August 24 2011): [Apple newsroom](https://www.apple.com/ie/newsroom/2011/08/24Steve-Jobs-Resigns-as-CEO-of-Apple/), [CNN Fast Facts](https://us.cnn.com/tim-cook-fast-facts).

**Financials (fiscal 2027 Q3, quarter ended October 25 2026, still under his leadership)**

- Revenue of about $115.8 billion (+103% year over year, +20% sequentially); GAAP net income of $65.287 billion (+105%); diluted EPS of $2.70; non-GAAP gross margin of 74.9%.
- Data center $107.6 billion (+110%, roughly 93% of total); other segments $8.2 billion (+42%).
- Q4 guidance of about $130 billion ±3%, gross margin 71%–72%, excluding China data center revenue; fiscal 2028 growth outlook raised to about +75%.
- Source: company earnings release and call.

**Market and ratings**

- 13% opening decline, roughly $500 billion of market value lost, first close below $4 trillion since July 2024, cumulative decline above 13% over five sessions, and the 2.9% close on November 18: exchange data and press reports, November 2026.
- Bernstein from outperform to market perform, target $400 to $200; Baird, Citi, Morgan Stanley, and Bank of America following with cuts: press reports.
- Moody's outlook from positive to stable: rating agency notice and press reports.

**Industry and policy**

- Vera Rubin NVL72 and Vera CPU shipping in volume in Q3, running at CoreWeave, Google Cloud, Azure, Oracle Cloud, and Nebius: company disclosure.
- Tightened supply chain financing terms (no guarantees during construction, guarantees voided on delay, neocloud support reviewed deal by deal): press reports.
- GTC Berlin 2026 five-layer framing, "producer not consumer," and the $50 billion figure for a 1 GW AI factory: company blog and keynote transcript.
- BIS interim final rule on restricting remote access to advanced semiconductors: US Commerce Department BIS notice.
- Chinese Foreign Ministry spokesperson Mao Ning's November 12, 2026 response: regular press conference transcript.
- The "Jensen Huang is Nvidia" line and Newman's Jobs/Cook comparison: as quoted in press coverage.

**On the reason for the resignation**

- The notice cites conduct inconsistent with the company's code of business conduct. This essay does not discuss, repeat, or evaluate any personal details, and treats the event only as a governance event that has already occurred.

---

*Personal analysis, not investment advice. Repost with attribution.*
