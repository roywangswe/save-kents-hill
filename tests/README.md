# Testing the site without touching real data

These steps are for whoever maintains the code. Organizers don't need them.

Firebase's emulators run a private copy of the database and sign-in on your own computer, so you can sign pledges, submit stories and use Organizer tools without anything reaching the real site.

## One-time setup

1. Install [Node.js](https://nodejs.org) 20 or newer and Java 21 or newer.
2. Install Firebase's command-line tools: `npm install -g firebase-tools`
3. In this `tests` folder, run `npm install`.

## Check the security rules

From the `tests` folder:

```bash
npm test
```

This runs `rules.test.mjs` against `setup/firestore.rules`. It checks, for example, that a visitor can sign only their own pledge, that pledge amounts and volunteer details stay private, that nobody can inflate the public total, and that only organizers can publish stories. Run it after every change to the rules, before pasting them into the Firebase console.

## Try the whole site in test mode

1. From the project folder, start the emulators:
   ```bash
   firebase emulators:start --project save-kents-hill --only auth,firestore
   ```
2. In a second terminal, serve the site from the project folder:
   ```bash
   python3 -m http.server 8765
   ```
3. Open http://localhost:8765/?emulator. A yellow bar says "Test mode". Everything you do goes to the test database and disappears when you stop the emulators.
4. To test Organizer tools, add a test organizer to the test database:
   ```bash
   curl -X PATCH -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' "http://127.0.0.1:8080/v1/projects/save-kents-hill/databases/(default)/documents/admins/organizer@example.com" -d '{"fields":{"role":{"stringValue":"organizer"}}}'
   ```
   Then click **Organizer sign in**, choose **Add new account**, and enter `organizer@example.com`.

Test mode only works on `localhost`, so the live site always uses the real database.
