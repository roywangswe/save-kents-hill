# Save Kents Hill: website setup guide

This guide puts the Save Kents Hill website on your own web address (for example savekentshill.org). It takes about an hour, and no coding is needed. Follow the steps in order.

**What you'll set up**

- **A domain name** (your web address): about $10 a year each at Cloudflare. Buy savekentshill.org and savekentshill.com.
- **Vercel**: hosts the website pages. Free Hobby plan (see the note on Vercel's terms under "Free plan limits").
- **GitHub**: holds the site's files, so organizers can edit them in the browser and Vercel publishes each change. Free.
- **Google Firebase**: stores pledges, volunteer sign-ups and stories, and handles organizer sign-in. Free plan, no credit card needed.

**What's in the folder**

| File | What it is |
|---|---|
| index.html | The website itself |
| app.js | The site's working parts (forms, slideshow, organizer tools) |
| config.js | Connects the site to your Firebase database. You fill this in (step 2) |
| firestore.rules | The security rules that decide who can read and change what (step 3) |
| SETUP-GUIDE.md | This guide. You don't need to upload it |

Use one shared campaign Google account (for example savekentshill@gmail.com) for Firebase, GitHub and Vercel, so access doesn't depend on one volunteer's personal account.

## Step 1: Create the Firebase project

1. Go to console.firebase.google.com and sign in with the campaign Google account.
2. Click **Create a project**. Name it "save-kents-hill". You can turn Google Analytics off.
3. Stay on the free **Spark** plan. Don't add a payment method yet.

## Step 2: Connect the website to Firebase (config.js)

1. In the Firebase console, click the gear icon → **Project settings** → **General**.
2. Under **Your apps**, click the web icon (</>). Name the app "website". Leave "Firebase Hosting" unticked. Click **Register app**.
3. Firebase shows a block of code containing `const firebaseConfig = { ... }`. Copy the six values inside the braces (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId).
4. Open **config.js** in a plain text editor (TextEdit in plain-text mode on a Mac, Notepad on Windows). Replace each `PASTE_...` value with your own, keeping the quotation marks. Save.

These values aren't secret. They're meant to be visible to anyone who opens the website. The security rules in step 3 are what protect your data.

## Step 3: Create the database and add the security rules

1. In the Firebase console's left menu, go to **Build → Firestore Database** → **Create database**.
2. Choose a location close to Maine, such as **nam5 (United States)** or **us-east1**. You can't change this later.
3. Choose **Start in production mode**.
4. Once it's created, open the **Rules** tab. Delete everything in the editor, paste in the whole contents of **firestore.rules**, and click **Publish**.

## Step 4: Turn on sign-in

1. Go to **Build → Authentication** → **Get started**.
2. On the **Sign-in method** tab, enable **Anonymous**. This quietly gives each visitor's browser an ID, so people can sign the pledge without creating an account, and each person can only change their own entry.
3. Enable **Google** as well, choosing the campaign email as the support email. Organizers use this to sign in.

## Step 5: Add your organizers

Organizers can approve stories, see volunteer details and pledge amounts, and edit the letter of intent.

1. Go to **Firestore Database → Data** → **Start collection**.
2. Collection ID: `admins`
3. Document ID: the organizer's Google email address, **all lowercase** (for example `jane.smith@gmail.com`).
4. Add one field: name `role`, type string, value `organizer`. Click **Save**.
5. To add more organizers, click **Add document** in the `admins` collection and repeat. To remove an organizer, delete their document.

## Step 6: Put the website online with Vercel

The recommended setup keeps the files on GitHub. Every change saved there goes live on Vercel automatically.

1. Create a free GitHub account for the campaign at github.com. Make a new repository named `save-kents-hill`. Choose **Add file → Upload files** and upload index.html, app.js, config.js and firestore.rules (with your filled-in config.js).
2. Sign up at vercel.com with that GitHub account and choose the free **Hobby** plan.
3. In Vercel, choose **Add New → Project** and import the `save-kents-hill` repository. Leave the framework preset as **Other**, with no build command, and click **Deploy**.
4. Within about a minute you'll have a working address ending in `.vercel.app`.

For a quick first look without GitHub, you can drag the folder onto vercel.com/drop instead. Each new drop creates a separate project, so use the GitHub route for the real site.

## Step 7: Buy the domains at Cloudflare and connect them to Vercel

Buying the domains at Cloudflare keeps them in the campaign's hands, whichever Vercel account ends up hosting the site. Buying takes about 10 minutes and connecting about 20.

**Buy the domains**

1. Create an account at cloudflare.com with the campaign email. Turn on two-factor sign-in under **My Profile → Authentication**.
2. In the Cloudflare dashboard, open **Domain Registration → Register Domains**. Search for `savekentshill.org` and buy it for one year. Repeat for `savekentshill.com`. Cloudflare charges the registry's price with no markup.
3. Leave auto-renew on so the names can't lapse by accident, and put a reminder in the calendar for October 2027 to decide whether to keep them. An expired domain can be bought by anyone.

**Connect savekentshill.org to Vercel**

1. In your Vercel project, open **Settings → Domains → Add** and type `savekentshill.org`. If Vercel offers to add `www.savekentshill.org` and redirect it, accept.
2. Vercel marks the domain **Invalid Configuration** and shows one or two DNS records to add (a type, a name and a value for each). Keep that page open.
3. In Cloudflare, open `savekentshill.org` → **DNS → Records → Add record**. Enter each record exactly as Vercel shows it.
4. **Set each record's Proxy status to "DNS only" (grey cloud), not "Proxied" (orange cloud).** Leaving it orange is the most common cause of certificate errors and of Vercel never showing the site as connected.
5. Back in Vercel, the status usually changes to **Valid Configuration** within a few minutes, and Vercel sets up the secure padlock (HTTPS) by itself. If it hasn't changed after an hour, check the record values and the grey cloud again.

**Connect savekentshill.com**

1. In Vercel, add `savekentshill.com` (and `www.savekentshill.com`) to the same project. When Vercel asks, set both to **redirect to savekentshill.org**, so every address leads to one site.
2. Add the records Vercel shows to `savekentshill.com` in Cloudflare the same way, again set to **DNS only**.
3. Test by typing each of the four addresses into a browser. All should land on https://savekentshill.org with a padlock.

## Step 8: Allow your domain in Firebase

Organizer sign-in only works on addresses you approve here.

1. Firebase console → **Authentication → Settings → Authorized domains** → **Add domain**.
2. Add `savekentshill.org`, `www.savekentshill.org`, `savekentshill.com` and your `.vercel.app` address.

## Step 9: Set up the site's content

1. Open your site. At the very bottom, click **Organizer sign in** and sign in with an organizer's Google account.
2. An **Organizers** link appears in the menu at the top. Under **Site settings**, fill in the committee email, the public link to the site, an optional fundraising goal and the letter of intent. Click **Save settings**.

## Step 10: Test everything before announcing

Use a private or incognito browser window, so you test as a regular visitor would:

- Sign the pledge. Your name should appear under "Who has signed", and the count should go up.
- Fill in the "How can you help?" form.
- Submit a short story with a photo. It should **not** appear in the slideshow yet.

Then, as an organizer:

- Check the review queue under Organizers, and approve the test story. It should appear in the slideshow.
- Check that your test sign-up appears in the volunteer table.
- Try **Copy volunteers as CSV** and paste the result into a spreadsheet.

When you're done, delete the test entries in **Firestore Database → Data**.

## Updating the site later

To change text on the page, open index.html in the `save-kents-hill` repository on github.com, click the pencil icon, make the change and click **Commit changes**. Vercel publishes it automatically within a minute or two. The letter of intent, contact email and goal can be changed anytime from Organizer tools, without touching the files.

## Free plan limits, and what to do if the campaign takes off

**Firebase (free Spark plan):**
- 50,000 database reads and 20,000 writes a day.
- 1 GiB of stored data and 10 GiB of downloads a month.

The site is built to stay well within these limits. It shows only the 20 most recent signers and loads stories 12 at a time. Photos are shrunk and only load when someone scrolls to them. One visit uses roughly 30–40 reads, so the free plan handles around a thousand visits a day. If you go over a limit, that part of the site stops working until the limit resets.

If the campaign goes viral, upgrade the project to the pay-as-you-go **Blaze** plan. The free allowance still applies, and anything beyond it typically costs cents. **Set a budget alert** (for example $10) under Usage and billing when you upgrade.

**Vercel (free Hobby plan):** the pages are small, so normal campaign traffic should stay within the free allowance. If a limit is exceeded on the Hobby plan, that feature can stay unavailable for up to 30 days. Watch the **Usage** page during big pushes.

**Vercel's terms:** the Hobby plan is limited to non-commercial, personal use. A volunteer campaign where nobody involved earns money from the site should reasonably fit that, but it is a judgment call. If the site later takes donations, or anyone is unsure, move the project to a paid Pro team or ask Vercel support. Keep the domains in the campaign's own account either way.

## Moving entries over from the claude.ai version

Entries made on the claude.ai version don't transfer automatically. Before switching, an organizer should use **Copy volunteers as CSV** and **Copy pledges as CSV** there and save the results in a spreadsheet. Ask anyone who already signed to sign again on the new site, or keep the spreadsheet as your record.

## Security notes

- **What protects your data:** the rules in firestore.rules. Visitors can only create or change their own pledge, sign-up and pending story. Volunteer details, pledge amounts and stories waiting for review can only be read by the person who wrote them and by organizers. Only organizers can publish stories or change site settings.
- **One limit:** each browser counts as one signer. A determined person could clear their browser and sign again, and spam submissions are possible. The approval queue keeps stories clean. For extra protection against automated spam, you can later turn on Firebase **App Check** with reCAPTCHA.
- **Data protection:** volunteer contact details are personal information. Only add organizers you trust, and remove people's access when they leave the committee.
