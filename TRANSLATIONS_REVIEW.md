# Translation review

**Status: not yet reviewed by native speakers.** All non-English text in `src/i18n/locales/` (Hindi, Tamil, Telugu, Bengali, Marathi, Kannada, Malayalam) was machine-assisted and must be checked by a fluent native speaker of each language before any production or user-study use.

This matters more than usual here: the warnings give safety advice to older people under stress. A wrong word can confuse them, or make a dangerous call sound harmless.

## What each locale file contains

| Section | Used for | What reviewers should check |
|---|---|---|
| `ui` | All screen text | Natural, polite and simple wording for elderly users, and consistent terms across screens |
| `categories` | Warning label, reason and recommended action | **Highest priority.** The meaning must be exact, calm and unambiguous. Nothing may suggest a caller is "safe" |
| `scenarios.*.lines` | Sample conversations | Realistic phrasing a scammer would actually use in that language |
| `scenarios.*.detail` | "Explain" text | Accuracy of the advice (e.g. 1930 helpline, the number on the bank card) |
| `keywords` | Detection engine | Missing common phrasings, regional variants and romanised forms. Watch for over-broad words that would flag ordinary calls |
| `commands` | Voice commands | How people really say "repeat", "explain", "what should I do", "stop", etc., including romanised and code-mixed forms |

## Automated guarantees (already in place)

`npm test` verifies for every language:
- every UI key exists (TypeScript `Locale` type);
- each sample script escalates on the same lines as English (none → caution → high), and the expected scam category matches on each key line;
- every voice-command phrase maps back to its own command only, so no phrase triggers two different commands.

Reviewers who change scripts, keywords or commands should run `npm test` afterwards.

## Known points to review

General (all languages):
- **Substring matching:** in Indic scripts, keywords match as substrings so that inflected forms are caught. Short words (e.g. "block", "install", "officer", "right now") may therefore match more widely than in English. Please flag any that would fire on everyday conversation.
- **Romanised spellings:** check that they reflect how people actually type or say them (e.g. Hinglish *giraftar*, *turant*, *kisi ko mat batana*).
- **Bank and UPI terms:** these are kept in Latin script (UPI, PIN, OTP, KYC, AnyDesk, RBI) because that is how they are commonly said. Confirm this is natural in each language.
- **Greetings:** some languages have no everyday "good afternoon". Check the time-of-day greetings.
- **"No clear warning detected":** must not be translated as "safe" or "no danger".

Bengali (from the translator's notes):
- `greetingAfternoon` uses "নমস্কার", because Bengali has no common afternoon greeting.
- "কেন" (why) as an *Explain* command matches inside any question containing it.
- "বন্ধ করুন" (Stop command) and "বন্ধ হয়ে যাবে" (threat keyword) are close. They do not currently collide.
- Short threat/urgency keywords "ব্লক", "মামলা" and "এখনই" may be broad.

## Sign-off

| Language | Reviewer | Date | Notes |
|---|---|---|---|
| Hindi | | | |
| Tamil | | | |
| Telugu | | | |
| Bengali | | | |
| Marathi | | | |
| Kannada | | | |
| Malayalam | | | |
