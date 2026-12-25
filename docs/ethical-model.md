# An ethical model for language technology with marginalised communities

**The case of Kinga Binti, Narok and Kajiado Counties, Kenya**

**Draft for discussion, 25 December 2026.** No partner organisation, community or ethics committee has
approved this document. It does not state legal requirements. Everything marked **To decide** is open.

## 1. The question it answers

The project's third objective is an ethical model for language technology in linguistically marginalised
communities, with consent, data sovereignty and community trust as its main factors.

Kinga Binti collects stories about female genital mutilation (FGM) and child marriage in English, Kiswahili
and Maa. A story can put the narrator at risk if the wrong person reads it, and a wrong label can harm a
survivor or a whole community. So the model has to say who decides, and not only how data is protected.

It has five principles. For each, this document separates three things that are easily mixed up: what the
software enforces, what people have to do, and what nobody has decided yet.

## 2. The model in short

| Principle | What it means here |
|---|---|
| 1. Two levels of consent | The community is asked about the project. Each narrator is asked about their own story, and always has the last word. |
| 2. Data sovereignty | The organisation and community that the stories come from decide what is done with them. |
| 3. Community trust | People can see what is done with their stories, get something back, and can complain. |
| 4. No harm to narrators | Safety comes before data. A story that is dangerous to collect is not collected. |
| 5. People judge, software assists | No label about a story counts until a person has read it. |

If two principles conflict, the narrator's safety comes first, and then the narrator's own decision.

## 3. Two levels of consent

The project's literature review points to African data ethics based on Ubuntu, which stresses communal consent.
The model uses that idea with one limit, because of the subject: some of those who speak for a community may
support the practice, or be the person a narrator is afraid of. Community consent alone could then silence the
people whom the project is for.

| | Community agreement | Narrator's consent |
|---|---|---|
| Question | May this project work here, and on what terms? | May we write down your story? |
| Who answers | People the community recognises, including women, young people and, where it is safe, survivors | Only the narrator |
| If the answer is no | No stories are collected there | The story is not recorded |
| What it cannot do | Oblige anyone to speak, or reveal who did | Speak for anyone else |

**Community leaders are never told who told a story, who refused or who withdrew.**

**The software enforces**

- The form stays locked until the worker confirms consent. The server refuses stories without it.
- Consent can be withdrawn at any time without a reason. The story, its details and its reviews are deleted
  together. A random code, the organisation and the times of consent and withdrawal remain.
- A withdrawn story is refused if a device sends it again.
- Consent and withdrawal are kept in a signed log, in which later changes can be detected.

**People have to**

- read the consent text aloud in a language that the narrator understands, away from others
- accept a no without asking why, and make sure that help never depends on telling a story
- hold the community meetings and write down what was agreed. The app has no place for community agreements.

**To decide**

- **What the narrator is told about analysis.** The text that workers read aloud says what is kept, who can see
  it and how to withdraw. It does not say that software analyses the story, that the stories are used for
  research, or that a model may be trained on them. This has to be settled before stories are collected.
- Whether training a model needs a separate yes, so that a narrator can agree to one and refuse the other.
- Who may speak for a community, and how those with less power are heard.
- The Maa consent text. None exists yet, and it must be written or confirmed by a Maa speaker. The Kiswahili
  text also has to be checked by a speaker.

## 4. Data sovereignty

Hosting the data locally is not enough. Sovereignty means that the people the stories come from can say no to
a use, and that the no has an effect.

**The software enforces**

- Each organisation sees only its own stories, consent records and results.
- Only coordinators and admins can download stories. Each download is logged with who, when and how many.
- Analysis, translation and speech recognition run on the project's own server. No story is sent to an
  outside AI service.
- The app does not depend on one supplier: its database and models can be hosted by a partner.

**People have to**

- sign a data-sharing agreement before the first download. **The app does not check whether one exists.**
- delete downloaded files when a narrator withdraws, because the app cannot reach them

**What an agreement should settle**

1. Which stories, for which purpose, and for how long
2. Who may receive them, and that they may not be passed on
3. Whether they may be used to train a model, and who controls that model
4. How withdrawals reach everyone who holds a copy, and how fast
5. Who approves publications, and quotes in particular
6. What happens to the data when the project or the partnership ends
7. Who can end the agreement, and how

**To decide:** who owns a trained model, who may use it, and whether a community can ask for it to be retired.

## 5. Community trust

Trust is earned by behaviour that people can check, not by a policy.

**The software enforces**

- A public page explains without a login what is kept, who reads it and how to withdraw.
- The app shows counts of reviewed stories and gives no risk level for a place. With fewer than five reviewed
  stories in a sub-county, it says that there are too few to tell.
- The accuracy page shows the results of each language separately, and warns when there are too few stories.

**People have to**

- bring the findings back to the communities before publishing them, in their language and also in spoken form
- let communities correct a wrong reading, including the meaning of Maa words in the keyword list
- never present the counts as how common FGM is in a place. They show where stories were collected.

**To decide:** whom people can complain to outside the project team, what the community receives in return, and
how often the findings are brought back.

## 6. No harm to narrators

**The software enforces**

- There is no field for a name, and age is a range. Voice recordings are deleted after they are turned into text.
- Story text is hidden on lists until someone chooses to show it. Stories waiting on a device are encrypted.
- Field workers do not see the analysis, because the narrator is often next to them.
- Kenya's national help lines, 1195, 116 and 999, are on every page.

**People have to**

- ask narrators to leave out names, and check for them. A story can identify someone without a name, above all
  in a small place where people know each other.
- know what to do when someone is in danger. The app shows numbers, but it alerts nobody.
- look after the workers and reviewers, who read distressing stories repeatedly

**To decide**

- **Narrators under 18.** Until the rules are confirmed, no story is saved if the narrator's age group is
  “Under 18”. The software relies on the age that the worker enters, so workers must ask before the story is told.
- What a worker must do, and may promise, if a narrator reports a child in danger. This has to be known
  before consent is asked, because it limits confidentiality.
- The partner's own contact for urgent help. It is missing in the app.

## 7. People judge, software assists

A survivor and a supporter of the practice can use the same words. Software that confuses them would do harm.

**The software enforces**

- A person decides what each story is about. The app only suggests, and it never suggests that a narrator supports
  the practice.
- Reviewers answer before they can see the suggestion.
- Two reviewers answer independently. If they differ, the story counts as unclear until someone else decides.
- A trained model is refused if it was not better than the keywords in its test.

**Rules for training a model**

- No model has been trained yet. Training starts only when the consent, the agreement and the ethics approval
  cover it.
- Results are reported for each language. An average may not hide that Maa does worse.
- One organisation's stories are kept out of training, to test whether the model works elsewhere.
- **A model cannot forget a single story.** After a withdrawal, the story is removed from the data, but a model
  trained earlier can still contain traces of it. Narrators have to know this before they agree.
- No decision about a person may be based on the app's output.

**To decide:** whether a model is trained again after a withdrawal, and how soon.

## 8. Who decides

| Open decision | Proposed: who decides | Needed before |
|---|---|---|
| Consent text on analysis, research and training | Partner, community and ethics committee | Collecting stories |
| Rules for under-18s | Partner and ethics committee | Collecting stories |
| What to do when someone is in danger, and contacts | Partner | Collecting stories |
| Who speaks for a community | Partner and community | Collecting stories |
| Consent text in Kiswahili and Maa | Speakers of each language, with the partner | Collecting stories |
| Which approvals and data protection duties apply | University, ethics committee and a legal adviser | Collecting stories |
| Meaning of “speaks in favour of the practice” | Experts on FGM and child marriage | Reviewing stories |
| Data-sharing agreement | Partner and university | The first download |
| Control of a trained model, and withdrawal after training | Partner and community | Training a model |
| Complaints, and what the community gets back | Partner and community | Publishing findings |

## 9. Limits

- Principles in software protect only against what the software can see. It cannot tell whether consent was
  freely given or whether someone was listening.
- Whoever has full access to the server can read the stories. That group has to stay small and known.
- A withdrawn story stays in encrypted backups for up to 30 days, or longer if new backups fail.
- The model was written by the project team and has not been discussed with a community. Until it has been, it is
  a proposal *for* communities and not one made *with* them.

## 10. How to find out whether it works

To answer the research question, the model itself has to be tested. We propose to:

1. discuss it with the partner and in community meetings, and record what they change
2. ask some narrators afterwards, if they agree and it is safe, what they understood they had agreed to
3. count refusals and withdrawals. **None at all is a warning sign**: people may not feel free to say no.
4. compare the accuracy for Kiswahili and Maa, and how often reviewers disagree in each
5. review the model with the partner once a year, and after every incident

## Basis

The principles come from the project's objectives and its literature review, which covers African data ethics
(ACM FAccT 2025). They are close to the CARE Principles for Indigenous Data Governance: collective benefit,
authority to control, responsibility and ethics (Global Indigenous Data Alliance, 2019). Check both sources
before citing them. The statements about the software were compared with its code on 25 December 2026.
