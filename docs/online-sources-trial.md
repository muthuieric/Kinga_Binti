# Trial: online sources

A working draft for 2027. It is on the branch `trial/online-sources`, in its own folder, and not committed.
It has its own database (`kingabinti_online_trial`) and ports, so it cannot touch the real stories.

## Try it

```bash
cd ~/Downloads/NLP_Maa/Kinga_Binti_online_trial
./run-online-trial.sh            # made-up examples only
./run-online-trial.sh --live     # real public sources too
./run-online-trial.sh --delete   # deletes the trial's database
```

The first start asks you to choose a login for the trial. Then open http://localhost:3100/online.
Keep the real app stopped, or log in to it again afterwards: both use the same login cookie in the browser.

## Sources, all free

| Source | Needs | What is read |
|---|---|---|
| Made-up examples | nothing | 10 invented texts that show every step |
| Kenyan news sites (Capital FM, KBC, Taifa Leo) | nothing | Title and introduction from their search feeds |
| GDELT, a news index | nothing | Titles of news from Kenya. Often slow or busy |
| YouTube | a free key | Comments under up to 5 videos per search |

**YouTube key:** in the Google Cloud console, create a project, switch on *YouTube Data API v3*, and create an API key
limited to that API. Put it in a file named `.env.online` in this folder, as one line: `YOUTUBE_API_KEY=...`.

Not included: X is paid. Facebook, Instagram and TikTok need an approved research application. WhatsApp and private groups are
not public.

## What happens to each text

1. A coordinator or admin chooses a source and a topic, and presses the button. Nothing is collected on its own.
2. Links, emails, @names and phone numbers are taken out. The writer's name and profile are never read.
3. Left out: other topics, texts that are too short, and texts whose writer seems to be under 18.
4. The keyword tool makes a guess. Reviewers answer first and see the guess afterwards.
5. Everything is deleted 30 days after it was collected, also reviewed items and their counts.

The table has no link to the stories, so nothing gets into the overview, the signals or the consent records.

## Limits

- Names written inside a sentence are not found. A person has to look for them.
- An age is noticed only in plain sentences such as "I am 14" or "nina miaka 14".
- Maa is not recognised, and sarcasm is not understood.
- It shows what is said online, not what happens in Narok or Kajiado.

## Before real use

- [ ] Ethics approval that covers online data
- [ ] Legal advice on Kenya's Data Protection Act, and whether a NACOSTI permit is needed
- [ ] The terms of each site and of YouTube's API read and accepted by the responsible organisation, including storage and deletion
- [ ] Which organisation is responsible, and what it does if a post suggests that a child is in danger
- [ ] The question that the partners want online data to answer
- [ ] A Kiswahili speaker has checked the page's texts and the search words
- [ ] Automatic deletion also while nobody uses the app (now it happens when the page is opened)
