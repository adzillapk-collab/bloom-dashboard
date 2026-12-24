# Bloom

One place for every video ad we make, for direct clients and for white-label partners' clients.
Everything is organised **Client → Campaign → Ads**, and each ad keeps its versions and its variations.

- **Add videos**: paste a Drive folder, or just one or two video links. Each video becomes a new ad, the next version of an ad, or a variation of one. Adding the same folder again only brings in what's new. Folders inside it become folders in the campaign (Fire, Water, Roofing), and **Update from Drive** keeps them in step when one is renamed or a video is moved. A client's page lists their campaigns; click one to fold it open and see its folders. Bloom remembers which ones you left open.
- **Variations**: made months later, they still sit with the original (`JOHN-0042`, `JOHN-0042-B`, `JOHN-0042-C`). Each ad has a Claude prompt that knows its script, why it works and what was already tried.
- **Winners**: star the best live ads and note why they work.
- **All ads**: search everything by code, client, hook or what's in the video.
- **Home**: what needs you now, the clients waiting on something, then the latest campaigns.
- **Clients**: every client A to Z with their latest videos. A client opens on all their videos, one row per campaign. Hover a client in the sidebar to pin them on top.
- **Search** (press `/`): clients, campaigns and ads. Type a client's name and press Enter to open them.
- **Side by side**: an ad with variations shows as a stack; click it to see them all next to each other.
- **Review**: ads to watch and approve, ads being changed, and every note and approval on one page. A note from whoever approves an ad sends it back.
- **Board**: all ads by stage (All ads, then Board).
- **New**: add videos, start a campaign, plan an ad, or copy the Claude prompt.
- **Copy Claude prompt** (in the sidebar): paste it where you make the ads. Claude writes `creatives.json`; put it in the Drive folder with the videos and **Add videos** fills in the summary, script, hook and tags of each ad. Any other `.json` name works too.
- **Ad names** generated automatically: `JOHN-0042_9x16_BeforeAfter_ColorReveal_V2`

Stack: Next.js 16 (React) · Tailwind 4 · Drizzle ORM · Neon Postgres · deploys to Vercel.

## Two versions

Each design is saved under its own name (a git branch). They share the same data.

- `v2-light`: the light, simpler design
- `v1-dark`: the dark design before it

Switch with `git switch v1-dark` or `git switch v2-light`, then restart the tool. Commit any changes first.

## Who gets in, and how

Everyone signs in with **Google**, and only if an admin has added their email or approved their sign-up. Direct clients can sign in too, to their own small area. Or send them the Drive links instead (**Copy Drive link** on an ad; **Share** on a campaign).

| Role | Can |
| --- | --- |
| Creative director | Everything an editor does, and approves direct clients' ads |
| Editor | Add videos, upload versions, submit for review |
| Media buyer | Add videos, mark approved ads as live, star winners |
| Partner | Sees only their own clients: comments and approves |
| Client | Direct clients only. Sees their own videos once we've approved them: approves, or writes what to change. No drafts, internal notes, names or other clients |

Everyone on the team has a **role** (the job, above) and an **access** level, set separately in Settings. **Standard** does what the role does. **Admin** can do everything, whatever the role: people, sign-ups, deleting clients, approving direct clients' ads. Partners and clients can't be admins.

**Signing up:** the sign-in page has **Create an account**. That only sends a request: the admin sees it behind the **bell** (top of the sidebar), says who they are (a team role with its access, a partner, or which client) and approves or rejects. Until then they can't open anything. A rejected person can't ask again unless you press **Undo** under Rejected. No email is sent either way.

**A client's login:** add their Google email under the client's **Settings → Client login**. Then **Share → Copy link for (client)** on a campaign, and send it to them. They sign in and land on that campaign, with their other campaigns in the sidebar. **See what they see** in the same menu shows their page. The link only works for them once the tool is online.

Add the team's emails in **Settings**, a partner's on the partner's page. One person can have several: separate them with commas. Removing an email signs that person out.

**First sign-in, or Google login is broken:** run `npm run admin:login`. It prints a link that signs in the first admin and works for 10 minutes.
For the live site: `npm run admin:login -- https://YOUR-APP.vercel.app` (`AUTH_SECRET` in `.env.local` must match Vercel's).

**Sign-in switched off:** with `SKIP_LOGIN=1` in `.env.local`, the tool on your own PC opens straight as the admin. Remove that line and restart to use Google login again. The live site ignores it.

**See it as a partner or client:** with the sample data running, sign-in on or off (`npm run dev:sample`), open `http://partner.localhost:3000/auth/skip?as=partner` or `http://client.localhost:3000/auth/skip?as=client`. Each address keeps its own sign-in. It never works on the real data.

### Google login

Free, and no other service involved. In https://console.cloud.google.com, in the same project as the Drive key:

1. **Google Auth Platform → Get started**: app name "Bloom", your email, audience **External**.
2. **Audience → Publish app**, so it isn't limited to test users. It only asks for the name and email address, so Google doesn't have to review it.
3. **Clients → Create client → Web application**. Under **Authorised redirect URIs** add:
   - `http://localhost:3000/auth/google/callback`
   - `https://YOUR-APP.vercel.app/auth/google/callback` (once it's online)
4. Put the client ID and secret in `.env.local` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then restart. Never share the secret.

## Run it locally

```bash
npm install
cp .env.example .env.local     # then set AUTH_SECRET
npm run db:push                # creates the tables
npm run db:seed                # adds the team, clients and naming options
npm run dev
```

Open http://localhost:3000.

With `DATABASE_URL` empty, a local database is created in `./.pglite`, so you don't need Neon to try it.
Use `npm run db:seed -- --demo` to also add a few sample creatives.
Stop `npm run dev` before running `db:push` or `db:seed` against the local database (only one process can open it).

## Deploy (GitHub + Neon + Vercel)

### 1. Neon database
1. Create a project at https://console.neon.tech. Note its **region**: Vercel should run in the same one (step 3).
2. Click **Connect** and copy the **pooled** connection string (`postgresql://…-pooler…/neondb?sslmode=require`).
3. Put it in `.env.local` as `DATABASE_URL=…`, then run:
   ```bash
   npm run db:push
   npm run db:seed
   ```

### 2. GitHub
Push this folder to a new repository. `.env.local` and the local database are git-ignored.

### 3. Vercel
1. **Add New → Project** and import the repository. The framework is detected automatically.
2. Under **Environment Variables**, add:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | Neon pooled connection string |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | see "Google login" above |
   | `AUTH_SECRET` | output of `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
   | `NEXT_PUBLIC_GOOGLE_API_KEY` | see below |

3. Under **Settings → Functions → Function Region**, pick the region closest to your Neon project. Every page asks the database a few things in turn, so a far-away region makes every page slow.
4. Deploy. Changing `AUTH_SECRET` later signs everyone out.

When `src/db/schema.ts` changes (new columns or indexes), run `npm run db:push` against Neon before deploying.

### Staying fast with many ads
- Lists use `listCreatives`, which leaves out the long texts. Counts come from `getStageCounts`, never from loading the ads.
- Links in long lists use `HoverLink`, so a page full of cards doesn't preload every ad.

## Videos from Google Drive

Videos play in Google Drive's own player, embedded on the page. Google streams a light copy it makes of every upload, so playback is quick even for heavy exports. Drive's player doesn't share its playback time with other websites, so a note's time is typed by hand (optional).

What you need:

- The video files must be shared as **"Anyone with the link can view"**. Files inside a folder shared this way inherit it.
- A Google API key with the Drive API enabled, set as `NEXT_PUBLIC_GOOGLE_API_KEY`. **Add videos** needs it to read folders and files. It's free: in https://console.cloud.google.com create a project, enable **Google Drive API**, then **Credentials → Create credentials → API key**, restricted to the Google Drive API and to your site (`http://localhost:3000/*`, `https://YOUR-APP.vercel.app/*`).

## How the workflow runs

| Step | Who | What they do |
| --- | --- | --- |
| Campaign | Team | **New campaign**: client, name, footage folder link, what's needed, due date |
| Add videos | Team | **Add videos**, paste a folder or video links, tick the videos. They land in review, or as live if they already run |
| To do | Team | Or **Plan an ad** that isn't made yet: title, format/angle/hook, brief, editor |
| Editing | Editor | Uploads the export to the client's Drive folder, pastes the file link as V1, clicks **Submit V1 for review** |
| In review | Partner, or the admin for a direct client | Watches in Drive's player and adds notes, or clicks **Approve**. The first note sends it back to the editor |
| With client | A direct client with a login | After the admin approves, they watch it and click **Approve**, or write what to change, which sends it back to the editor. Said yes on WhatsApp instead? The admin clicks **Approve for (client)** |
| Changes requested | Team | Export V2 into the same Drive folder (deleting V1 is fine), then **Update from Drive** on the campaign. Each new file is matched to its ad by name ("AD - 1 v2.mp4" → "AD - 1"); confirm or change the match. It becomes V2 and goes back to review. Or paste a single file link on the ad page |
| Ready to launch | Media buyer | Copies the ad name into Ads Manager, clicks **Mark as live** |

The ad name follows `CREATIVEID_FORMAT_ANGLE_HOOK_VERSION`. Because the Creative ID never changes, results in Meta can later be matched back to the creative.

After that, from the ad's own page, whenever you like: **Variations** → *Claude prompt*, *Brief an editor*, or *Add finished videos*.

## Useful commands

```bash
npm run db:studio   # browse the database in a web UI
npm run lint        # type-check
npm run admin:login # a 10-minute link that signs in the first admin without Google
```
