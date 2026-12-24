# What SlideZap stores, and for how long

This describes what the code in this repository does. Whoever runs an installation is responsible
for it and publishes their own policy on the site. The contact address shown there is set when the
site is built (`CONTACT_EMAIL`); this repository holds none.

Where this text says Cloudflare, an installation on a [server of its own](SELF-HOSTING.md) keeps the
same data on that server, for the same time. The policy on the site is written for the people who use
it: it says what is kept and for how long, and leaves out the providers and the technical parts below.

Such an installation may keep the slide images in a private bucket of a storage provider instead.
They are erased from it at the same moments as below, and the server holds the ones on screen in
memory only.

## Audience

The audience has no account and is never asked for a name or an e-mail. A quiz, when the
presenter runs one, asks for a nickname.

- The browser makes up a random identifier for each room. It is used to count devices, to keep one
  vote per device and one click per link per device. Clearing the browser gives a new one.
- The live room stores that identifier with the times it was first and last seen, its vote and the
  links it opened. Reactions are stored as totals, not per device.
- **Quiz** (optional, off unless the presenter turns it on): whoever wants to play picks a
  nickname. The live room stores it next to the random identifier, with the answers, the time each
  took and the points. Nicknames are **shown to the whole room** in the ranking and the podium, so
  do not use your real name if you would rather not be recognised. Devices that only watch are
  asked for nothing. The ranking is just for fun and is worth no prize of value.
- All of it is erased with the room (see below). What remains for the presenter are numbers and,
  after a quiz, the nicknames on its podium.
- **IP addresses are not stored** by SlideZap. An address is used in passing to limit two things:
  guesses of room codes that do not exist, and abuse reports.
- An abuse report keeps the room, the reason and the text typed, and nothing about who sent it. Do
  not put personal data in that text.

## Presenters

| Where                                  | What                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Firebase Authentication (Google)       | E-mail, name, password (kept and protected by Google; SlideZap's server never receives it) and, with Google sign-in, the basic Google profile                                                                                                                                                                                              |
| Cloud Firestore (Google)               | Account status, dates and usage counts; presentations (titles, slide titles, the text and the colours read from the slides, the layout chosen for the phones, settings, links, notes, quiz questions and answers); talks (code, title, dates, summary with counts and the labels of the most opened links); abuse reports about your talks |
| Cloud Firestore (Google)               | The report of each talk: counts, link labels and, after a quiz, its questions and podium nicknames (see below)                                                                                                                                                                                                                             |
| Cloud Firestore (Google)               | Invites, as a SHA-256 of the e-mail address and the account that used it. The address itself is not stored                                                                                                                                                                                                                                 |
| Cloudflare Durable Objects (images)    | The slide images. **The PDF itself never leaves your computer**                                                                                                                                                                                                                                                                            |
| Cloudflare Durable Objects (live room) | A copy of the presentation made when the room opens (slides, their text when a phone layout is on, links, notes, quiz, your display name), your account id, the audience data above and hashes of the pairing codes and room tokens                                                                                                        |
| Cloudflare Durable Objects (usage)     | Daily request counts, the size of each presentation and the times at which accounts were opened in the last hour, with nothing about whose they are. No personal data                                                                                                                                                                      |

**Sign-up check** (optional, off unless whoever runs the site turns it on): the sign-up page loads
Cloudflare Turnstile, which looks at signals of the browser and at the IP address to tell people
from robots, under Cloudflare's own policy. SlideZap gets a token, asks Cloudflare whether it is
good and keeps neither the token nor the answer. It is loaded nowhere else: not for the audience,
nor in the panel.

Data may be processed outside Brazil: Firebase Authentication and Cloudflare's network operate
worldwide, even with the database located in São Paulo.

Notes and slides not yet shown, or their text, are never sent to the audience. Neither is the right answer of a
quiz question before it is revealed.

When the presenter allows it, the audience can download as a PDF the slides they could already see on
their phones, from the end of the talk until the links page expires. The phone makes the file itself,
out of the same images. A slide the talk did not reach, or passed while the images were paused, is not
in it, and the original PDF is not involved. New presentations come with this allowed, in a box the
presenter sees before sending the file; presentations from before the option existed have it off.

When someone pastes the link of an open room into an app like WhatsApp, the app reads the page and
gets the **title of the talk** for the card it shows, with the general image of the site. It gets no
slide and no name. That copy stays in the conversation, out of reach of any deletion here. A room
that ended, was deleted or never existed gives the same general card.

## Talk report

When a talk ends, its numbers are kept as a report that only the presenter's account can read:
time on each slide, reactions and link clicks per slide and per link, and every 10 seconds the
reactions sent and the people connected (longer windows past 8 hours). Apart from the quiz below, it
holds counts only, and it has no identifier of anyone in the audience. The presenter can export it as
a JSON file, which is made in the browser; that copy is theirs to keep or delete.

After a quiz the report also has each question asked, its options and right answer, how many chose
each one, the median time to answer, how many played and the podium. The podium carries the
**nicknames** people chose, with their scores; nothing links a nickname to a device or to the
random identifier. The exported file of such a talk carries these nicknames too.

## How long

| Data                          | Kept                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------- |
| Account and presentations     | Until you delete them                                                                             |
| Slide images                  | Erased after 90 days without use; their text, links and notes stay, and the PDF can be sent again |
| Speaker notes in a live room  | Removed from the room as soon as the talk ends; your presentation keeps them                      |
| Live room                     | Ends by itself after 7 days idle                                                                  |
| Links page and live room data | 7 days after the talk ends, then erased. If the summary could not be saved yet, up to 7 days more |
| Talk summaries and reports    | 12 months                                                                                         |
| Abuse reports                 | Until the reported account is deleted; there is no automatic expiry                               |
| Invites                       | Until withdrawn, or until the account that used it is deleted                                     |
| Daily usage counts            | About 30 days                                                                                     |

Expired data is removed by a job that runs once a day, a limited number of items at a time, so a
backlog can take a few days more.

## Deleting

- **A talk**: deleting it erases the live room, the links page, the summary and the report at once.
- **A rehearsal**: resetting the numbers of a live room erases the reactions, votes, clicks,
  device list and time per slide recorded so far, and the quiz players and answers.
- **A presentation**: deleting it removes images, links, notes and quiz. Talks already given keep their
  own copy of the links until their page expires.
- **Your account**: deleting it asks for an explicit confirmation. The server removes
  presentations, images, talks, summaries, talk reports, abuse reports about your talks, your invite and the account
  record; then your browser removes the sign-in from Firebase Authentication. If the server part
  stops halfway, the daily job finishes it. The job cannot remove the sign-in: if your browser
  never gets to that step, your e-mail and name stay in Firebase Authentication until the
  operator removes them in the Firebase console.
- **A blocked account** that is deleted keeps one record with the account id and the word
  "blocked", so that deleting is not a way around the block.

When the operator takes a talk off the air, or blocks an account, the slide images are erased too.

Deleting cannot reach copies already on other people's devices. Slide images are served as
permanent files and may stay in the caches of browsers that saw them, and of Cloudflare's network,
for up to a year.

Copies the operator made with the backup script are outside this automatic process and must be
deleted by the operator.

## On your device

- The language you chose.
- Audience: the random identifier of each room (`localStorage`).
- Screen: the slide images, slide titles, links, the position of the talk and the files of the page
  itself (Cache Storage, with a service worker limited to the screen), so a talk goes on without
  internet. The talk data is erased when the screen sees the room end.
- Screen: the theme in use. Remote: the size of the notes (`localStorage`, `sessionStorage`).
- Screen and remote: a cookie with the room token, for that room only, for up to 7 days. SlideZap
  sets no other cookie.
- Presenter: the Firebase sign-in session (IndexedDB); a SHA-256 fingerprint of the PDFs already
  sent, to resume an upload (`localStorage`); the screen PIN and the remote link while the tab is
  open and the time of the last confirmation e-mail (`sessionStorage`); and, while an account is
  being deleted, a mark that it is under way (`localStorage`). Deleting the account clears what
  the panel kept, except the language.

There are no advertising trackers. With Google sign-in, Google's window may keep its own cookies.

**Visit count** (optional, off unless the site was built with a measurement ID): the public pages ask,
and only after a yes load Google Analytics, with its advertising features off. It sets cookies whose
names begin with `_ga`, for up to 6 months after the last visit. The answer is kept in
`localStorage`; a later no erases those cookies. A browser that sends Global Privacy Control is never
asked nor counted. No other page can load it: their content security policy does not allow it.

## Logs

The server writes, for each request, the route pattern, the status, the duration and at most an
internal room identifier without the room code; for the daily job, counts. No e-mail, account id,
IP address, code, PIN, token or participant identifier. Request URLs are not logged. Cloudflare
and Google keep their own records as providers, under their own policies.

## Your rights

Under Brazil's LGPD you may ask what is held about you, have it corrected or deleted, and ask
where it is shared. Most of it you can see and delete yourself in the panel. For the rest, use the
contact on the site.
