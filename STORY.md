# The Last Local — Story

Sources: `src/story/script.ts`, `director.ts`, `dialogue.ts`, `src/game.ts`; proposals: `md/update.md`. Code review only, not a playtest.

## Scenes in order

0. **Title:** start or continue.
1. **Night Journey:** as Aarav, look around and hear birthday-dinner banter on the 11 PM Dahisar–Mira Road local.
2. **Unexpected Stop:** overhead-wire failure; inspect the window and abandoned building (also advances automatically).
3. **Decision:** wait (Sana trust), investigate, or question Meera (Meera trust). Every branch follows Kabir outside after a mysterious sound/light.
4. **Muddy Clearing:** watch the approach, then examine the entrance.
5. **Inside:** explore with a flashlight; the door slams, unexplained ticking starts, and Meera recalls previous visitors.
6. **Knocking Above:** approach the stairs; three knocks, a falling frame, a shadow and whispered names precede upstairs exploration.
7. **Old Photograph:** uncover and flip the photograph; confront Meera's unchanged appearance fifteen years earlier.
8. **Records/Sealed Room:** collect three clues, unlock the third-floor room, set its clock to **11:30**; leave the bell silent. Wrong times reset the puzzle; ringing at the correct time blocks Good.
9. **Meera's Memory:** watch/listen to her account; take the bell.
10. **Watchman Calls:** descend toward friends' voices/torches. The wrong northern corridor returns you to the records room; repeated mistakes intensify the scare.
11. **Final Choice:** break the bell, flee, or answer/ring.

## Characters and Meera

The present five are **Aarav** (player), **Rohan** (joker, later frightened), **Sana** (observant skeptic), **Kabir** (curious instigator), and **Meera** (trapped returning presence). Others: **Watchman**, **PA announcer**, Meera's four unnamed former friends, and four unnamed replacement passengers in Secret.

Meera's hints: absent reflection reported in dialogue; uncertain boarding location; fear/knowledge of the ruin; warnings against giving names, looking upstairs and ringing; incomplete memories; implemented disappearances; the old photograph, newspaper and note. She admits answering her name fifteen years ago. Photo-warning authorship remains uncertain.

## Rule, clues and endings

Answering the name-call binds the responder. Meera answered; four escaped without answering. The incomplete count makes the place seek five again. The Watchman's origin and deeper reason for specifically five: **not found**.

Required evidence: ticket (~11 PM; move chair/open drawer), register (11 PM outage, second bell thirty minutes later), photograph reverse (“Five came in. Four came back”; do not answer).

Optional: missing-woman newspaper, cassette of five laughing then a bell, Meera's anti-counting note.

**Good:** all clues, carried bell, unanswered flag; break bell, release Meera, dawn at 05:42/47 missed calls. All optionals add her thank-you message. **Bad:** flee; train announcement/fifth-seat cycle repeats. **Secret:** answer/ring; Aarav becomes the haunting voice.

## Implementation versus plans

All scenes/endings have connected runtime handlers; completion unverified. Trust adds guidance. Reflection/selfie visuals: **not found**, dialogue only. Planned second ticket, companion-separation sequence and response-count-forced Secret ending: **not found** in implementation.
