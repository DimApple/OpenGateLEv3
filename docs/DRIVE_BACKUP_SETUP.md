# Google Drive backup: one-time setup

Google makes every app that saves into Drive register itself first. This gives the app a **Client ID**:
a public name tag (not a password) that only works from the web addresses you list. It takes about
ten minutes of clicking, once. Google renames its menus now and then, so the wording may differ
slightly from this guide.

Do this signed in with the Google account whose Drive should hold the backups.

1. Go to **console.cloud.google.com**. Accept the terms if asked.
2. Top bar, the project picker → **New project**. Name it `Open Gate`, then **Create**, and make sure it's selected.
3. Menu ☰ → **APIs & Services** → **Library**. Search **Google Drive API**, open it, press **Enable**.
4. Menu ☰ → **Google Auth Platform** (older name: **OAuth consent screen**) → **Get started**.
   - App name: `Open Gate`. Support email: yours. **Next**.
   - Audience: **External**. **Next**.
   - Contact email: yours. **Next**, tick the agreement, **Create**.
5. **Audience** (in the same section) → **Test users** → **Add users** → your Gmail address, plus anyone
   else who will back up from their own browser. **Save**. (The app stays in "Testing"; that's fine for a
   production team. Google shows a "Google hasn't verified this app" notice the first time: press
   **Continue**.)
6. **Data access** → **Add or remove scopes** → find `.../auth/drive.file` ("See, edit, create and delete
   only the specific Google Drive files you use with this app") → tick it → **Update** → **Save**.
7. **Clients** → **Create client**.
   - Application type: **Web application**. Name: `Open Gate web`.
   - **Authorized JavaScript origins** → **Add URI** → `https://dimapple.github.io`
   - **Create**. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`).
8. Send the Client ID to Claude (it's safe to paste; it isn't a secret). It goes into
   `src/io/driveConfig.ts`, and the next published version shows **Connect Google Drive** on the home page.

## What the app can and can't see

The app asks for `drive.file`: it can only see and change files **it created**, in the
`Open Gate backups` folder. It can't read anything else in the Drive.

## How it behaves

- Home page → **Connect Google Drive** (a Google window opens once; choose the account, allow).
- Every project gets one copy per day in **Open Gate backups**, named like
  `2026-12-12 The Last Reel.opengate`. The last 30 days of each project are kept.
- While the app is open it backs up changed projects every 10 minutes and when you switch away.
- Google lets a web app keep that permission for about an hour. After that the home page says so, and
  **Back up now** (one click, no typing) carries on. There's no way around this without running a server.
- To restore: download the file from Drive, then Home → **Open project file**.
