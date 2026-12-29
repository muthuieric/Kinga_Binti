# Online sources

The page **Online sources** (`/online`) collects public news and posts about FGM, child marriage and gender-based violence
(GBV). They are kept apart from the stories: nothing from here gets into the overview, the signals or the consent records.

Real sources are **switched off** until someone sets `ONLINE_LIVE=true`. Without it, only made-up examples can be loaded.

## What is feasible

| Platform | Free? | In the app |
|---|---|---|
| Kenyan news with a search: Capital FM, K24, KBC, People Daily, Taifa Leo, Talk Africa | yes | Title and introduction |
| Kenyan news with a feed of the newest articles: Eastleigh Voice, Kenyans.co.ke, The Standard, Tuko | yes | Title and introduction, only if on a topic. Works best with a search every day |
| GDELT, an index of news worldwide | yes | Titles of news from Kenya. Often slow or busy: on the day of the check it answered without any results |
| YouTube | yes, with a free key | Comments of the last 30 days under up to 5 videos per search |
| Bluesky | yes | Public posts of the last 30 days that name Kenya or are in Kiswahili |
| Mastodon | yes | The same, by hashtag. Few posts are about Kenya |
| X | no, paid | By hand |
| Facebook, Instagram, TikTok | only after an application is approved | By hand |
| WhatsApp, closed groups, private messages | not public | Never |
| Google News, Reddit | their rules for programs forbid it | No |
| ReliefWeb | refused the app without registration | No |

Checked on 30 December 2026. These rules change, so check them again before real use.

**By hand:** reviewers, coordinators and admins can type in what they saw in public on Facebook, Instagram, TikTok, X, radio or TV.
It goes through the same steps as everything else.

## Switching it on

1. Settle the list under "Before real use" below.
2. Add to `.env` in the main folder:

   ```
   ONLINE_LIVE=true
   YOUTUBE_API_KEY=
   ```

   For the YouTube key, create a project in the Google Cloud console, switch on *YouTube Data API v3*, and create an API key that is limited
   to that API. Without a key, all other sources work.
3. Start the app again.
4. On the page, a coordinator or admin chooses **Every day** or **Every week** under "Search automatically", or searches one source with the button.

The worker does the automatic searches, so it has to be running. `run-dev.sh` and Docker Compose both start it.

## What happens to each text

1. Only fixed search words are sent out (`backend/app/online/topics.py`), never a story or something a user typed.
2. Links, emails, @names and phone numbers are taken out. The writer's name and profile are never stored, and there is no link to
   a single comment or post.
3. Left out: other topics, texts that are too short, posts older than 30 days, and texts whose writer seems to be under 18.
4. The app makes a guess from keywords. Reviewers answer first and see the guess afterwards.
5. The text is deleted 30 days after it was collected, also if it was reviewed. A one-way code of its address, its topics and its date stay longer
   (news about a year, posts about a month), so that it is not collected again and news can be counted per month.

For news, the app also lists the counties that are named. For posts and comments it does not.

## Limits

- It shows what is said online, not what happens in Narok or Kajiado. More news can mean more attention, not more cases.
- It does not find victims and raises no alarm. If a text suggests that someone is in danger, a person has to act on it.
- Words are matched, not meaning. Sarcasm is not understood, and Maa is not recognised.
- Names written inside a sentence are not found. A person has to look for them.
- An age is noticed only in plain sentences such as "I am 14" or "nina miaka 14".
- A few Kiswahili posts come from Tanzania.
- The count per month depends on what each site's search returns, usually its 10 newest matches.

## Before real use

- [ ] Ethics approval that covers online data
- [ ] Legal advice on Kenya's Data Protection Act, and whether a NACOSTI permit is needed
- [ ] The terms of each site, of YouTube's API, Bluesky and Mastodon read and accepted by the responsible organisation, including storage and deletion
- [ ] Which organisation is responsible, and what it does if a post suggests that a child is in danger
- [ ] The question that the partners want online data to answer
- [ ] A Kiswahili speaker has checked the page's texts and the search words
