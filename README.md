# Hockey Budget Tracker

A simple, private budgeting app for hockey families. Track expenses for several players, give each player their own budget, set up recurring payment plans and compare spending year over year. Keep a separate record of team trips, with hotels, travel costs and your own ratings.

It runs in your web browser with nothing to install. You can put it online for free and install it on your phone like a regular app, and it keeps working without an internet connection.

## Getting started

1. Double-click **`index.html`** to open it in your browser (Edge, Chrome, Firefox or Safari).
2. Add your players, or click **Explore with sample data** to try it with made-up numbers first. You can remove the sample data later from **Settings → Backup & data**.

Tip: bookmark the page so you can open it again quickly. To use the app on your phone, see [Put it on your phone](#put-it-on-your-phone).

## Put it on your phone

A phone can't open a file from your computer, so first put the app on a free website. Then install it from that website. It gets its own icon, opens full screen like any other app and works offline at the rink.

### Step 1: Publish it (free)

**Netlify (easiest):**

1. Create a free account at [netlify.com](https://www.netlify.com/).
2. Go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag the whole **Hockey Budget Tracker** folder onto the page.
3. Netlify gives you a web address like `https://random-name-123.netlify.app`. You can change the name in the project's settings.
4. Open the address on your phone. If it asks you to log in, change the project's settings so that anyone with the link can visit it.

**Or GitHub Pages:** create a free public repository on [github.com](https://github.com/), upload the contents of this folder (**Add file → Upload files**), then go to **Settings → Pages**, choose **Deploy from a branch**, pick **main** and **/ (root)**, and save. Your address will be `https://your-username.github.io/repository-name/`.

Publishing uploads only the app itself, never your players or expenses. Anyone with the link can open the app, but they only see their own data, which is empty until they add some.

### Step 2: Install it

- **iPhone or iPad:** open the address in **Safari**, tap **Share**, then **Add to Home Screen**. If you see **Open as Web App**, leave it on. Tap **Add**.
- **Android:** open the address in **Chrome**, tap the **⋮** menu, then **Install app** (or **Add to home screen → Install**).
- **Computer (Edge or Chrome):** open the address and click the **Install** icon in the address bar.

Always open the app from its icon. On iPhone this matters: Safari can erase data for websites you haven't opened in a week, but Home Screen apps aren't affected.

### Step 3: Move your data over

Every copy of the app keeps its own separate data: the one you double-click on your computer, the published one, and the one on each phone. To move your data:

1. In the copy that has your data, go to **Settings → Backup & data → Download backup**.
2. Send the backup file to your phone, for example by email or OneDrive, and save it to the phone's files.
3. Open the installed app from its icon (not a browser tab), go to **Settings → Backup & data → Restore from backup** and choose the file.

After that, pick one main device to keep your budget on. Copies don't sync with each other, so changes on one device won't show up on another.

### Updating the published app

1. Make your changes, then open **`sw.js`** in a text editor and change the version number on the `CACHE_VERSION` line, for example from `'v5'` to `'v6'`. Without this step, installed apps keep showing the old version.
2. Upload the folder again. On Netlify, open your project, go to **Deploys** and drag the folder onto the page. On GitHub, upload the changed files.
3. Shortly after the app is next opened, it shows **A new version of Hockey Budget is ready** with a **Reload** button. Your data is kept.

### App stores (optional)

You don't need an app store; the steps above give you the same experience for free. If you still want one, [PWABuilder](https://www.pwabuilder.com/) can package the published app for the stores:

- **Google Play:** one-time US$25 developer fee. New personal accounts must test the app with at least 12 people for 14 days before it can be published, and you need a privacy policy. PWABuilder also gives you a small `assetlinks.json` file to add to the website (in a `.well-known` folder) so the app opens without a browser bar. This works on Netlify; on GitHub Pages it needs extra setup.
- **Microsoft Store:** free for individual developers.
- **Apple App Store:** US$99 per year, and you need a Mac with Xcode to build the app. Apple may reject apps that are mostly a website in a wrapper (App Review Guideline 4.2).

## Pages

### Dashboard

- Totals for the selected year: total spent, budget remaining (or over budget) and average spent per month.
- A card for each player showing spent, budget, remaining and a progress bar, with quick actions to add an expense, edit the budget, add a payment plan and more.
- Spending by month and by category charts, recent expenses and upcoming plan payments.
- Use the year picker at the top to switch years. Next year is included so you can plan its budgets ahead of time.

### Players & budgets

- Add, edit, archive or delete players (name, jersey number, team, color, notes).
- Each player has their own budget for each year, and you can change one player's budget without affecting anyone else's. A budget carries forward to later years until you set a new one.

### Expenses

- Add expenses with player, amount, date, category, description and notes.
- When you add an expense you can split one cost evenly between several players.
- Search, sort and filter by player, category, year, and type (added by hand or from payment plans). Select several expenses to delete them in one go, or export the list to CSV.
- Negative amounts are refunds.

### Payment plans (recurring payments)

- Set up monthly payment plans, for example club fees paid in 10 monthly installments. Weekly, every-2-weeks, every-2-months and quarterly schedules are also available.
- Choose the number of payments, or leave it blank for an ongoing plan that runs until you stop it.
- Each payment is recorded as an expense on its due date. The app catches up on any payments that came due while it was closed the next time you open it.
- When you create a plan that started in the past, you can choose whether to record the payments that are already due.
- Plans can be edited, stopped, resumed or deleted. When editing, you can choose to also update the payments that were already recorded.

### Year over year

- Year cards, highlights and a year-by-year table that compares spending, budgets and changes between years.
- Spending by category and by player across years.
- A chart builder for creating your own comparisons:
  - Chart types: bar, stacked bar, horizontal bar, line, pie or doughnut.
  - Show by year, month, category or player, and split by year, player, category or budget vs. spent.
  - Measure amount spent or number of expenses, with an optional running total.
- Each chart can show its data as a table, be downloaded as a PNG image, duplicated or deleted. Tables can be downloaded as CSV.

### Travel

Travel is kept separate from player budgets. Trip costs don't count toward any player's budget, the dashboard or Year over year.

- Add a trip with its name, dates and notes. Only the name and dates are required.
- **Hotels:** for each hotel, save the name, address, check-in and check-out dates, number of rooms booked, the total price for the hotel (all rooms and nights combined) and notes. Trips saved by older versions of the app, which asked for a price per night, are converted to totals automatically. A trip can have several hotels, or none for a day trip.
- **Other costs:** food budget, gas, souvenirs and miscellaneous (parking, tolls and so on).
- **Ratings:** give each hotel stay 1 to 5 stars, or leave it as "Not rated".
- **Google Maps:** click a hotel's address to open it in Google Maps, or click **Directions** to get directions there. While typing an address, use **Check this address on Google Maps** to make sure it's right. Maps opens in a new tab and needs an internet connection.
- Totals at the top show the number of trips, total spent (hotels and other costs), hotel nights and the average cost per hotel stay. Use the **Year** picker to show one year or all years.
- Trips are grouped into **Upcoming & current** and **Past trips**.
- **Places we've stayed** lists each hotel with how many times and nights you stayed, the total spent there, when you last stayed, and your average rating. Stays with the same hotel name and address are combined. A stay is added once its check-in date arrives.

### Settings

- **Appearance:** light, dark or match-system theme; accent color (presets or any custom color); font; font size (12–22 px); spacing (compact, comfortable or spacious); corner style; chart colors; and animations on or off.
- **App name:** rename the app, for example "Smith Family Hockey".
- **Money & dates:** currency, date format, whether to show cents, and the month your hockey season starts. With a September start, for example, years are shown as seasons like "2026-27".
- **Categories:** add, rename, recolor or delete expense categories. Expenses in a deleted category move to "Other".
- **Backup & data:** download a backup, restore from a backup, export all expenses to CSV, load or remove sample data, or erase everything.

Most changes show an **Undo** button for a few seconds.

## Your data

- Everything is saved automatically in **this browser on this device** (browser local storage). Nothing is uploaded anywhere, even when the app is published online.
- Your data does not move automatically to other browsers or devices; see [Move your data over](#step-3-move-your-data-over). Clearing your browser's site data or uninstalling the app can erase it.
- **Download a backup now and then** (Settings → Backup & data). Backups include everything: players, budgets, expenses, payment plans, trips and settings.
- To move to another computer: download a backup on this one, copy the file over, open the app on the other computer and use **Restore from backup**.
- The dashboard reminds you when your last backup is more than 30 days old. You can turn this off in Settings.

## Notes and assumptions

- Years are calendar years by default. Change the season start month in Settings if your season runs, for example, September to August.
- The default currency is US dollars; you can change it in Settings.
- Sample data uses made-up names and amounts.
- Payment plan payments are recorded while the app is open, or the next time it is opened.
- The Expenses page shows all years by default.

## Files

```
index.html             Open this to start the app
manifest.webmanifest   App name, colors and icons used when installing
sw.js                  Offline support (change CACHE_VERSION when you update)
css/styles.css         Styles, including light and dark themes
js/                    App code (pages are in js/pages/)
js/vendor/             Chart.js 4.6.2 (charts)
assets/                App icons (icon.svg and PNG sizes for phones)
```

## License notes

Charts are drawn with [Chart.js](https://www.chartjs.org/), which is included in `js/vendor/` under the MIT License (see `js/vendor/Chart.js-LICENSE.md`).
