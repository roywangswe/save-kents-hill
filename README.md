# Save Kents Hill website

The campaign website for savekentshill.org. It's plain HTML and JavaScript with no build step. Vercel publishes every change saved to the `main` branch, usually within a minute.

## What's here

| File | What it is |
|---|---|
| `index.html` | The page itself: text, layout and the open letter |
| `app.js` | Forms, story slideshow, share buttons and organizer tools |
| `news.html`, `news.js`, `news-format.js` | The News & updates page (/news). Organizers post from Organizer tools → Post news or an update. The December 7 letter is built into `news.html` |
| `config.js` | Connects the site to Firebase. Until it's filled in, the site shows a "preview only" banner and the forms don't save |
| `hero.jpg` | Watercolor of the hall at the top of the page |
| `share.jpg` | The preview picture Facebook, LinkedIn, X and text messages show when someone shares the link |
| `vercel.json` | Security settings Vercel sends with every page, and clean addresses (/news instead of /news.html) |
| `brand/` | Site icons cropped from the watercolor (browser tab, phone home screen), plus the older red bell logo, no longer used on the site |
| `setup/SETUP-GUIDE.md` | Step-by-step setup for Firebase, Vercel and the domain |
| `setup/firestore.rules` | Database security rules, pasted into the Firebase console |
| `tests/`, `firebase.json` | Automatic checks of the security rules and a private test mode. See `tests/README.md` |

`README.md`, `setup/`, `tests/` and `firebase.json` are listed in `.vercelignore`, so they aren't published on the website.

## Making a change

1. Open the file on github.com and click the pencil icon.
2. Make the edit and click **Commit changes**.
3. Check the site a minute later.

Common edits:
- **Open letter:** search `index.html` for `Open Letter`. Once Firebase is set up, organizers can also paste the final letter under Organizer tools on the site, and that version replaces the one in the file.
- **Pledge wording:** search `index.html` for `pledgeText`.
- **Top-of-page text:** search `index.html` for `class="hero"`.
- **Share preview picture:** replace `share.jpg` with another 1200 × 630 image. If the site address ever changes, update the `og:image` address in `index.html` to match.

## Turning the forms on

Follow `setup/SETUP-GUIDE.md` steps 1–5 to create the Firebase project, then paste its settings into `config.js` and commit. The values in `config.js` aren't secret; the rules in `setup/firestore.rules` are what protect the data.

## Undoing a mistake

Every change is kept in the history. On github.com, open the file, click **History**, find the last good version and copy its contents back, or ask whoever set this up to revert the commit.
