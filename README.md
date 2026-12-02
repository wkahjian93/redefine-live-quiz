# REDEFINE Live Quiz

A live classroom quiz for the big screen. The host laptop shows the questions. Players answer on their phones by tapping one of four symbols (★ ◆ ● ▲). It works with any phone browser, and nobody needs to install anything.

- **host.html** is for the laptop connected to the projector. It creates the game and shows the PIN, the QR code, the questions, the results, the leaderboard, the podium and the Table vs Table ranking.
- **index.html** is for the players' phones. They enter the PIN, a nickname (their Instagram handle) and their table (1 to 6).

There are two modes:

| Mode | When | What it needs |
| --- | --- | --- |
| **Demo** | `config.js` is empty, or the link ends with `?demo=1` | Nothing: no internet, no account. Host and "phones" must all be **tabs of the same browser on the same computer**. For rehearsing only. |
| **Live** | `config.js` has your Firebase settings | Free Firebase project + the folder put online (Netlify or Vercel). Real phones, anywhere. |

---

## 1. Test on this laptop (demo mode)

1. Open the **Command Prompt** (press the Windows key, type `cmd`, press Enter).
2. Go into this folder (`cd` followed by the folder path, in quotes), then type this and press Enter:
   ```
   node serve.js
   ```
   It prints `REDEFINE Live Quiz is running.` Leave this window open. (To stop it later, click the window and press **Ctrl + C**.)
3. In Chrome or Edge, open **http://localhost:5219/host.html?demo=1**
4. Click **Create game**. You will see a 6-digit PIN and a QR code.
5. Open 3 more tabs (Ctrl + T) and go to the address shown under the QR code. It looks like `http://localhost:5219/index.html?pin=123456&demo=1`.
   In each tab, type a nickname (for example `@test1`), pick a table and click **Join**. The names appear on the host tab.
6. Go back to the host tab and press **Space** (or click **Start**).
7. In each player tab, tap a symbol. When everyone has answered, or the 20 seconds run out, the host shows the answer, the bars and the explanation.
8. Keep pressing **Space** to go through: Leaderboard, then the next question, and so on. After the last question come the Podium, then Table vs Table, then **Download CSV**.

Good to know:
- In demo mode, each tab remembers its own player, so refreshing a tab keeps the same person.
- **Clear demo data** on the start screen deletes old demo games from this browser.
- The QR code in demo mode points to `localhost`, so a real phone cannot open it. Real phones need live mode (steps 2 and 3).

Optional check for the scoring logic: `node test.js` in the same folder should end with `all good`.

---

## 2. Create the free Firebase database (about 10 minutes, once)

You need a Google account. The free **Spark** plan is enough: it allows up to **100 people connected at the same time**, which covers about 40 players plus the host.

1. Go to **https://console.firebase.google.com** and sign in.
2. Click **Create a project** (or **Add project**). Name it, for example `redefine-live-quiz`, and click **Continue**. Turn **Google Analytics off**, then click **Create project**, and when it is ready click **Continue**.
3. In the left menu, open **Build → Realtime Database** and click **Create Database**.
   - Location: **Singapore (asia-southeast1)** → **Next**.
   - Choose **Start in locked mode** → **Enable**.
4. Open the **Rules** tab. Delete everything in the box. Open `database.rules.json` from this folder in Notepad, copy all of it, paste it into the box, and click **Publish**.
   > Do **not** use "test mode" rules (`".read": true, ".write": true`). They let anyone on the internet read, change or delete everything in your database.
5. Click the **gear icon** (next to "Project Overview") → **Project settings**. Under **Your apps**, click the **web icon `</>`**. Give it a nickname (e.g. `quiz`), leave "Firebase Hosting" **unticked**, and click **Register app**.
6. You will see a block of code with `const firebaseConfig = { ... }`. Open `config.js` in Notepad and copy the five values between the quotes:
   ```js
   window.QUIZ_FIREBASE = {
     apiKey: "AIza...",
     authDomain: "redefine-live-quiz.firebaseapp.com",
     databaseURL: "https://redefine-live-quiz-default-rtdb.asia-southeast1.firebasedatabase.app",
     projectId: "redefine-live-quiz",
     appId: "1:1234567890:web:abc123"
   };
   ```
   If `databaseURL` is missing from the code Firebase showed you, copy it from **Realtime Database → Data** (it is the link at the top, starting with `https://` and ending with `firebasedatabase.app`).
7. Save `config.js`. Restart `serve.js` and open **http://localhost:5219/host.html** (this time **without** `?demo=1`). The badge at the top should say **LIVE**.

The `apiKey` is not a password. Firebase web keys are meant to be in the page. What protects the data is the rules from step 4.

**What the rules do and don't do.** Players can only add themselves once and give one answer per question. The answer time is stamped by Google's server, so it can't be faked, and answers after the deadline are refused. Games can't be listed or browsed. The rules do **not** use logins, though. Someone with technical skills who knows the PIN could still interfere with the scores. For a one-hour classroom game, that is an acceptable risk.

**After the event:** in **Realtime Database → Data**, hover over `games` and click the **trash icon** to delete all games. Nicknames are Instagram handles, which count as personal data, so don't keep them longer than you need to.

---

## 3. Put it online

You have to put the whole `live-quiz` folder online. (Firebase only stores the data. It doesn't host the pages.)

### Option A: Netlify Drop (easiest)
1. Go to **https://app.netlify.com/drop**.
2. Drag the **`live-quiz` folder** from File Explorer onto the page.
3. After a few seconds you get a link like `https://random-name-123.netlify.app`. Your pages are:
   - Host: `https://random-name-123.netlify.app/host.html`
   - Players: they scan the QR code, so you don't need to share this one.
4. **Sign up / log in (free) to keep the site.** Netlify deletes sites that are not claimed to an account after a short time. After logging in, you can rename the site under **Site configuration → Change site name** (for example `redefine-quiz`).
5. **To update later** (new questions, etc.): open the site in Netlify → **Deploys** → drag the folder onto the "Drag and drop your site output folder here" box.

### Option B: Vercel
1. Make a free account at **https://vercel.com**.
2. Easiest without Git: in the Command Prompt, run
   ```
   cd "<path to this live-quiz folder>"
   npx vercel deploy --prod
   ```
   and answer the questions (accept the defaults; there is no build step).
3. It prints a link such as `https://live-quiz-xyz.vercel.app`. The host page is that link + `/host.html`.

Always test the online link once (section 4) before the event.

---

## 4. Event-day checklist (19 Dec 2026)

**The day before**
- [ ] Open the online `host.html`. The badge says **LIVE**. Do a full run-through with 2 phones.
- [ ] Charge the laptop and phones. Bring an HDMI or USB-C adapter for the projector.

**30 minutes before**
- [ ] Connect the laptop to the projector. Open `host.html` in Chrome or Edge and press **F11** for full screen.
- [ ] Click **Create game**. Test with **2 phones**: one on the venue Wi-Fi, one on 4G/5G. Both should join, answer and see "Correct!". Then click **New game** to start a clean game for the audience.
- [ ] Turn off laptop sleep and notifications (Windows: Focus / Do not disturb). The host page also asks the browser to keep the screen on.
- [ ] Keep the **Shuffle answer positions** box ticked. In `questions.js` the right answer is always the 2nd option, and players would notice.

**Network tips**
- Venue Wi-Fi often has a sign-in page or blocks devices when the room is full. Tell players **"if the page doesn't load, switch off Wi-Fi and use mobile data"**. The quiz uses very little data.
- Put the host laptop on your **phone's hotspot** if the venue Wi-Fi is unreliable.
- At the start, say: "Use your Instagram handle as your name and choose your table number."

**During the game**
- **Space / Enter** = next step. **S** or the **End question now** button closes a question early. Space does nothing while a question is running, so nobody skips by accident.
- If a phone refreshes, locks or loses signal, the player just opens the page again and continues as the same player.
- If the **host laptop** refreshes or the browser closes, open `host.html` again and click **Resume game XXXXXX**. Scores are kept.
- Late joiners can join mid-game. They get 0 for the questions they missed.

**Backup plan**
- Keep a second device (laptop or tablet) logged in and ready. You can resume the same game there, because the scores are stored online. But **Resume** only appears on the device that created the game, so if you switch devices, start a new game.
- If the internet fails completely, switch to hands-up: read the questions from `questions.js` (printed), and let tables answer by holding up 1 to 4 fingers. Download the CSV first if you can.
- The **Download CSV** button (top right) works at any time during the game.

---

## 5. How to edit the questions

1. Open `questions.js` in Notepad (right-click → Open with → Notepad).
2. Each question looks like this:
   ```js
   {
     q: "What is the main job of insurance?",
     zh: "保险最主要的作用是？",
     options: [
       "To make you rich quickly",
       "To swap a small, known cost for protection from a big loss you can't afford",
       "To replace saving",
       "To pay for things you want"
     ],
     answer: 1, time: 20,
     explain: "That's asymmetric too: small known cost, protects against a big unknown."
   },
   ```
   - `answer` counts from **0**: 0 = first option, 1 = second, 2 = third, 3 = fourth.
   - `time` = seconds (5 to 120).
   - Keep the quotes `"..."`, the commas and the brackets. If text contains a double quote, use `'single quotes'` inside instead.
3. To add a question, copy a whole `{ ... },` block and paste it after another one. To remove one, delete its whole block.
4. Save. Check it: run `node test.js`. The question test expects exactly 10 questions, so if you change the number, that one test fails but the app still works. Then open `host.html?demo=1` and play it through.
5. Upload the folder again (section 3).

---

## 6. Export the results (CSV)

- Click **Download CSV** (top right of the host screen at any time, or the big button on the final Table vs Table screen).
- The file `redefine-live-quiz-PIN-DATE-TIME.csv` goes to your **Downloads** folder and opens in Excel or Google Sheets.
- Columns: **Rank, Nickname, Table, Total Score, Correct, Q1 … Q10** (points per question: blank = not played yet, 0 = wrong or no answer), **Join Time**.
- The CSV is built from the host laptop's memory plus the online results. Download it **before** clicking **New game**.

---

## How scoring works

- Correct answer: **points = round(1000 × (1 − (response time ÷ time limit) ÷ 2))**. An instant answer gets 1000 and a last-second answer gets 500.
- Wrong answer or no answer: **0**.
- Response time = the server time when the answer arrived − the server time when the question started. Slow or fast phone clocks make no difference.
- Answers up to 1 second after the deadline still count (as 500, if correct). Later answers count 0.
- One answer per player per question. The first tap is final.
- Same total score = same rank. Table vs Table = the average score per player at that table.

## Files

| File | What it is |
| --- | --- |
| `host.html`, `host.js` | Big-screen host app |
| `index.html`, `player.js` | Phone player app |
| `styles.css` | Look and colours for both |
| `questions.js` | The 10 questions: edit here |
| `config.js` | Firebase settings (empty = demo mode) |
| `backend.js` | Connects to Firebase or the offline demo |
| `core.js` | Scoring, ranking, tables, CSV (pure logic, tested) |
| `qr.js` | QR code maker (works offline, no internet needed) |
| `database.rules.json` | Security rules to paste into Firebase |
| `serve.js` | Tiny local web server for testing |
| `test.js` | Automatic checks: `node test.js` |
