# ACCES brand

This is the brand guide of ACCES and the ACCES Foundation: the rules for our logo, colours, type,
writing and photos, the logo pack, and our Office templates. The guide is written here, and every
change merged here is published for everyone.

This README is for people. Section 3 is for anyone who changes the guide. Section 5 holds the
owner's steps, B1–B8, and sections 6 and 7 what to do when a publish fails and where the
credentials are. Section 10 is for developers. The steps keep their numbers, so the owner, the agent
and the publisher's own messages name them the same way.

## 1. What this is

- **For everyone at ACCES:** the Brand Guide site in SharePoint,
  <https://acceskenya.sharepoint.com/sites/BrandGuide>. It has the guide's eight pages and four
  libraries: Logos, Templates, Guide and Canva kits. The templates are also in **File → New** in
  Word and PowerPoint on your computer, and the logos in SharePoint's picture picker (B8).
- **For everyone else** (designers, printers, our partners in Kakamega): the public brand kit,
  <https://github.com/ACCESKenyaOrg/brand/releases/latest>. It has the guide as a PDF and a Word
  file, the logo pack and the templates. Anyone can open it, with no account. It doesn't have the
  Canva kits: they're in the Canva kits library on the Brand Guide site (and, as files, in this
  repository: see below).

**This repository is public.** Anyone can read every file in it, and all its history. So nothing
private ever goes in it:

- no donor data;
- no email address but `info@acceskenya.org`, and no phone number but `+1 604 688 4880`;
- no SharePoint or Entra IDs. The site's address is fine, and so are GitHub's public numbers for the
  organization and this repository, `365297173` and `1498590631`;
- no person's name in a template's document properties: their author is `ACCES`.

This holds for the Canva kits too. They're in this repository, in `assets/canva-kits/`, so anyone
can find them on GitHub. Only the public brand kit and its "Source code" downloads leave them out.
A Canva kit must hold nothing private.

The checks on every pull request (section 3) refuse any other email address, phone number or ID they
find in a page, this README, the code or a template. Once B4, step 4 is done, a pull request can't
be merged until they pass.

## 2. Where things are

| Folder | What's in it |
| --- | --- |
| `pages/` | The guide's eight pages, one Markdown file each. SharePoint shows them, and the PDF and the Word copy are made from them. |
| `assets/logos/` | The logo pack: its folders, in `acces-logo-pack/`, and the same files as one ZIP. The designer's logo files are unchanged. We added `png-on-white/` (each lockup PNG on a plain white background) and two lines about it in the pack's own `README.md`, on 16 December 2026. |
| `assets/colours/` | One small PNG swatch for each colour on the Colour page, named after it, such as `leaf-orange.png`. The Colour page shows them. |
| `assets/microsoft-365/` | Microsoft 365's two top-bar logos. Never move them (section 9). |
| `assets/canva-kits/` | The Canva kits, one folder for each, such as `Instagram kit/`. Each holds a PDF of steps and a ZIP of the logos and fonts to upload into Canva. They go only to the Canva kits library, never to the public brand kit. |
| `templates/` | The finished templates: the PowerPoint template, the two letterheads and the two email signatures, named as SharePoint shows them. |
| `guide/` | How the PDF and the Word copy look: the PDF's stylesheet (`print.css`), the preview's (`preview.css`), the Word copy's styles (`reference.docx`), and the PDF's two fonts with their licences (`fonts/`). |
| `scripts/` | The code that builds the guide and publishes it. It runs on Node alone, with no packages. |
| `tests/` | The checks every change must pass. |
| `.github/workflows/` | The three workflows: **Publish the brand guide**, **Checks** and **Workflow lint**. |

`dist/` holds what a build makes. Git doesn't keep it.

## 3. Changing the guide

Every change goes through a pull request and gets the owner's OK before it's merged into `main`.
Merging publishes it (section 4).

### Change a page

1. Open <https://github.com/ACCESKenyaOrg/brand/tree/main/pages> and select the page, such as
   `colour.md`.
2. Select the pencil (**Edit this file**) at the top right of the page's text.
3. Make your change. "What a page may hold", below, has the rules.
4. Select **Commit changes...**.
5. In the window:
   1. In **Commit message**, say in a few words what you changed.
   2. Select **Create a new branch for this commit and start a pull request**.
   3. Select **Propose changes**.
6. Select **Create pull request**.

If you aren't a member of ACCESKenyaOrg, GitHub first makes your own copy of the repository (a
fork). Your pull request's checks then wait until the owner approves them (B4, step 1, part 4).

### Check the previews

1. Wait for the checks at the foot of the pull request: **Checks / Verify** and **Publish the brand
   guide / Build the guide and the kit**. Expected: a green tick beside each, after a few minutes.
2. If one has a red ✗, select **Details** beside it, then the step with the red ✗, and read its
   last lines:
   - **Build** says what's wrong, often naming the page (section 6 lists its messages).
   - **Verify** names the file and the rule. `MD013` is a line longer than 100 characters: break it
     in two, and it stays one paragraph.
3. Download the previews:
   1. Beside **Publish the brand guide / Build the guide and the kit**, select **Details**.
   2. Select **Summary**, at the top left.
   3. Under **Artifacts**, at the foot of the page, select `pages-preview`, then `brand-kit`. Each
      one downloads as a ZIP file.
4. Check them:
   1. Unzip `pages-preview` and open `index.html` in Edge or Chrome. It shows the eight pages, much
      as SharePoint will.
   2. Unzip `brand-kit`. It holds the guide as a PDF and a Word file, the logo pack's ZIP and the
      templates, exactly as they'll be published.

### Get the owner's OK, and merge

1. Ask the owner to review the pull request. To approve it, he selects **Files changed**, then
   **Review changes**, then **Approve**, then **Submit review**.
2. Once it's approved and every check is green, select **Merge pull request** (or **Squash and
   merge**), then **Confirm merge**.
3. Check the publish: in the repository, select **Actions**, then **Publish the brand guide**, then
   the merge's run. Expected: green ticks on its three jobs, **Build the guide and the kit**,
   **Publish to SharePoint** and **Post the release**, within about 15 minutes. The site and the
   public kit then show the change.

A change to nothing but this README, the tests or the Checks workflow doesn't start **Publish the
brand guide**, so it publishes nothing.

### What a page may hold

The build checks every page and refuses one SharePoint couldn't show. Its message names the page
and the problem (section 6).

- **The top of the page:** its `title` and `order`, between two lines of `---`, and nothing else:

  ```markdown
  ---
  title: Colour
  order: 3
  ---
  ```

  `home.md` has order 1, and no two pages have the same order. A new page's file name has only
  lowercase letters, digits and hyphens, and starts with a letter.

- **Headings:** the title comes from the top of the page, so a page has no `#` heading. Its sections
  start at `##`.

- **Links:**
  - to another page: its file name, as in `[Colour](colour.md)`;
  - to a file of the kit: `kit:` and the file's name in the public kit, as in
    `[the guide (PDF)](kit:ACCES-brand-guide.pdf)`;
  - to a library: `library:` and its name, as in `[Logos](library:Logos)`;
  - to a website: its full address, starting `https:`;
  - an email address: in angle brackets, as in `<info@acceskenya.org>`.

  A link can't point to a place inside a page (`#`), or start with `/`.

- **Pictures:** only the logo pack's own files and the colour swatches in `assets/colours/`, each in
  a paragraph of its own, with alt text that says what it shows:

  ```markdown
  ![The ACCES logo, stacked](../assets/logos/acces-logo-pack/png/acces-logo-stacked-1024.png)
  ```

- **No HTML:** write Markdown only. Bold, lists, tables, links and pictures are all fine.

- **Line length:** 100 characters at most. **Verify** checks it.

### SharePoint is output only

- Change the guide here, never in SharePoint. Each publish replaces the pages and files the
  publisher put there, so an edit made by hand in SharePoint is lost at the next publish.
- The publisher never deletes. A file removed or renamed here, or a page renamed, stays in
  SharePoint until someone deletes it there by hand.
- Leave its marks alone: the file `_published-from-github.txt` in each library, and each page's
  description, "Published from GitHub (ACCESKenyaOrg/brand). Changes made here are replaced at the
  next publish." They tell the publisher what's its own. Without them, it stops rather than touch
  the library or the page (section 6).

### Templates and logos

- **Templates are finished files: replace them whole.** Replacing one needs a developer as well as
  you. When you save a file, Office writes your name into its properties, as **Last Modified By**
  (**File → Info**), and gives you no way to set it back to `ACCES`. This repository is public, so
  the checks refuse a template that names a person: a developer must clear its properties before it
  goes in. To change one:
  1. Change it in PowerPoint or Word, and save it in the same format (`.potx` or `.dotx`), with the
     same name.
  2. Give it to a developer, who sets its author back to `ACCES` and clears **Last Modified By**.
     Don't open and save the file they give back, or your name goes back in.
  3. On GitHub, open `templates/`, then select **Add file → Upload files**, and add the file the
     developer gave back.
  4. Select **Create a new branch for this commit and start a pull request**, then **Propose
     changes**.
  5. Select **Create pull request**.
  6. Once it's merged and published, add the new file to the `Templates` library's **+ New** menu
     again (B8, "The templates on the web, through + New").

  The checks test it: its author must be `ACCES`, with no other person and no company in its
  properties (**File → Info**); it uses only Segoe UI and Aptos, and embeds no font; its logos are
  the pack's own. If a check fails, ask a developer. The email signatures are web pages: ask a
  developer to change them.

- **The Office templates were checked in real Office** on 2026-12-31, in Word and PowerPoint on
  the web. Each of the three opened with no repair prompt, with the right logo, the ACCES details,
  and Aptos and Segoe UI.

- **The logo pack is the designer's.** Never edit a logo. The designer's logo files are unchanged.
  On 16 December 2026 we added two things to the pack, in `acces-logo-pack/` and in the ZIP: the
  `png-on-white/` folder, where each PNG is its transparent twin in `png/` on a plain white
  background, made without changing a colour; and two lines about it in the pack's own `README.md`
  (the "PNG on white" line under "Which format where", and the `png-on-white/` line under "What's
  in the pack"). A new pack from the designer replaces `assets/logos/acces-logo-pack/` and
  `assets/logos/acces-logo-pack.zip` together. It needs the on-white files and those two README
  lines added back: a `png-on-white/` file for every lockup PNG. The checks compare the folder with
  the ZIP, and look for each twin.

- **The colour swatches follow the colours.** Each PNG in `assets/colours/` is its colour inside a
  thin Warm Slate border, made by `scripts/swatch.ts` from the hex codes in `scripts/brand.ts`. If
  a colour changes, a developer remakes its swatch. The checks compare each swatch with its colour,
  and fail if one is wrong, missing or extra.

## 4. Publishing: what a publish does

**Publish the brand guide** (`.github/workflows/brand.yml`) runs on each pull request and each merge
into `main` that changes what it builds (`pages/`, `assets/`, `templates/`, `guide/` or `scripts/`),
and whenever you select **Run workflow**. It has three jobs.

1. **Build the guide and the kit**, every time. It makes the PDF and the Word copy from the pages,
   gathers the kit, and makes the pages' preview and the pages as SharePoint will hold them. It
   keeps them with the run, as `brand-kit`, `pages-preview` and `sharepoint-pages`.

2. **Publish to SharePoint**, only on `main`, and only once `SHAREPOINT_SITE_URL` is set (B4). It:
   1. finds each of its four libraries, and checks that it's its own: marked with
      `_published-from-github.txt`, or empty. It makes `Logos`, `Templates` and `Guide` if one is
      missing. It never makes `Canva kits`: the owner makes that one by hand (B5, part 4), and has
      made it. If it isn't on the site, the run stops before it changes anything;

   2. uploads each file over its last copy:

      | Library | Files |
      | --- | --- |
      | Logos | `acces-logo-pack.zip`, and the pack's folders, in `acces-logo-pack/`: `svg/`, `pdf/`, `png/` (transparent), `png-on-white/` (the lockup PNGs on white) and `social/`, with the pack's README and contact sheet |
      | Templates | `ACCES presentation.potx`, `ACCES letterhead.dotx` and `ACCES Foundation letterhead.dotx`, and in `Email signatures/`, `ACCES email signature.html` and `ACCES Foundation email signature.html` |
      | Guide | `ACCES brand guide.pdf` and `ACCES brand guide.docx`, and in `colour-swatches/`, the PNG swatches the Colour page shows |
      | Canva kits | Each kit's folder from `assets/canva-kits/`, with its two files: for the Instagram kit, `Instagram kit/acces-instagram-kit-steps.pdf` and `Instagram kit/acces-instagram-kit-files.zip` |

   3. makes or updates the eight pages in **Site Pages**, and publishes each one: `brand-home.aspx`,
      `brand-logo.aspx`, `brand-colour.aspx`, `brand-type.aspx`, `brand-writing.aspx`,
      `brand-photos.aspx`, `brand-templates.aspx` and `brand-downloads.aspx`. Their links go to one
      another and to the files in the libraries;

   4. writes a summary on the run's page (B5).

3. **Post the release**, only on `main`. It posts the kit as a GitHub Release named
   `brand-kit-` and the date (UTC), such as `brand-kit-2026-12-16`, and marks it the latest, so
   <https://github.com/ACCESKenyaOrg/brand/releases/latest> always has the newest. A second run on
   the same day replaces that day's files. It doesn't wait for SharePoint, so a refusal there never
   holds the kit back. Its eight files are `ACCES-brand-guide.pdf`, `ACCES-brand-guide.docx`,
   `acces-logo-pack.zip`, `ACCES-presentation.potx`, `ACCES-letterhead.dotx`,
   `ACCES-Foundation-letterhead.dotx`, `ACCES-email-signature.html` and
   `ACCES-Foundation-email-signature.html`. The Canva kits aren't in it.

**What a publish never touches.** It never deletes anything, anywhere. It changes no file, library
or page that isn't its own. A library with one of its names that holds someone else's files, or a
page with one of its names that it didn't make, stops the run. (An empty library with one of its
names, such as `Canva kits`, made by hand in B5, becomes its own.) It never makes `Canva kits`. It
never changes the site's settings, permissions, menu, home page or theme, or the Brand Center: those
are the owner's steps (B6–B8). Its Microsoft permission reaches this one site and no other (B3).

A pull request's run only builds. The publisher's credential accepts `main` alone, so a pull
request can't reach SharePoint or the Release.

## 5. The owner's steps

> **Still to do: B4, step 1, part 4, and B4, step 4.** Part 4 makes a pull request from someone
> outside ACCESKenyaOrg wait for your approval before its checks run. While you're on that page,
> check part 2 too: if it lists the actions allowed, the list must include
> `actions/download-artifact@*`. Step 4 stops anyone merging a pull request into `main` before its
> checks pass. Everything else in B1–B4 was done on 2026-12-15, and B6, B7 and B8 on 2026-12-31.

B1–B4 come before the first publish, about 35 minutes in all. They're written in full, for the
record and in case one must be done again. B5–B8 come after the first publish, about 30 minutes in
all. The headings say when, and about how long. Where there's a check, "Expected:" says what you
should see.

**Never paste a secret into chat, a commit, an issue or a pull request.** The two Microsoft IDs (B2,
step 4) aren't passwords, but this repository is public: they go straight from Entra into GitHub's
secret boxes, and nowhere else.

### GitHub's secrets and variables

Wherever a step puts a value into a GitHub secret or variable, or replaces or removes one, start
here:

1. Open <https://github.com/ACCESKenyaOrg/brand/settings/secrets/actions> (on the repository,
   **Settings → Secrets and variables → Actions**).
2. Select the **Secrets** tab for a secret, or the **Variables** tab for a variable.

To add one:

1. Select **New repository secret** (or **New repository variable**).
2. In **Name**, type the name the step gives.
3. In **Secret** (or **Value**), paste the value.
4. Select **Add secret** (or **Add variable**).

To replace one:

1. Select the pencil (edit) beside it.
2. Paste the new value.
3. Select **Update secret** (or **Update variable**).

To remove one:

1. Select the bin (delete) beside it.
2. Confirm.

### Before the first publish (about 35 minutes)

#### B1. Check the site (about 5 minutes)

Done on 2026-12-15. The site is the one Microsoft 365 made for the Brand Center.

1. Open <https://acceskenya.sharepoint.com/sites/BrandGuide> and sign in with your ACCES account.

2. Check who can open it:
   1. Select the gear (**Settings**) at the top right, then **Site permissions**.
   2. Expected: you're listed under **Site owners**.
   3. Expected: **Everyone except external users** is listed under **Site visitors**. The Brand
      Center and Office's **File → New** need everyone at ACCES to be able to read the site.

3. Only if **Everyone except external users** is missing, add it:
   1. Select **Share site**.
   2. Type `Everyone except external users`, and select it in the list.
   3. Choose **Read**.
   4. Untick **Send email**.
   5. Select **Add**.

4. Optionally, rename the site:
   1. Select the gear (**Settings**), then **Site information**.
   2. In **Site name**, type `ACCES Brand Guide`.
   3. Select **Save**. The address stays `https://acceskenya.sharepoint.com/sites/BrandGuide`.

Don't share the site with anyone outside ACCES. People outside ACCES use the public kit (section 1).

#### B2. Register the publisher app in Microsoft Entra (about 10 minutes)

Done on 2026-12-15.

1. Open <https://entra.microsoft.com> and sign in as the Microsoft 365 admin.

2. Start the registration:
   1. In the left menu, select **Entra ID**, then **App registrations** (older menus: **Identity →
      Applications → App registrations**).
   2. Select **+ New registration**.

3. Fill in the form:
   1. **Name:** `ACCES brand publisher`.
   2. **Supported account types:** **Accounts in this organizational directory only (Single
      tenant)**.
   3. Leave **Redirect URI** empty.
   4. Select **Register**.

4. On the app's **Overview**, copy the two IDs:
   1. Copy **Application (client) ID**: it goes into GitHub secret `AZURE_CLIENT_ID` (B4, step 2).
   2. Copy **Directory (tenant) ID**: it goes into GitHub secret `AZURE_TENANT_ID` (B4, step 2).

5. Set the app's permissions:
   1. Select **API permissions**.
   2. On the **Microsoft Graph → User.Read** row, select **⋯**, then **Remove permission**, then
      **Yes, remove**. The app signs nobody in, so it doesn't need it.
   3. Select **+ Add a permission**, then **Microsoft Graph**, then **Application permissions**.
   4. Search for `Sites.Selected`, tick it, and select **Add permissions**.
   5. Select **Grant admin consent for** (your organization), then **Yes**.
   6. Expected: one row, **Sites.Selected**, of type **Application**, with a green "Granted for …".
      On its own, `Sites.Selected` opens nothing; B3 opens the one site.

6. Add the federated credential:
   1. Select **Certificates & secrets**, then the **Federated credentials** tab, then **+ Add
      credential**.
   2. **Federated credential scenario:** **GitHub Actions deploying Azure resources**
   3. **Organization:** `ACCESKenyaOrg`
   4. **Organization ID:** `365297173`
   5. **Repository:** `brand`
   6. **Repository ID:** `1498590631`
   7. **Entity type:** **Branch**
   8. **GitHub branch name:** `main`
   9. **Name:** `github-brand-main`
   10. Leave **Issuer**, **Audience** and **Subject identifier** as they fill themselves in.
       Expected: the subject reads
       `repo:ACCESKenyaOrg@365297173/brand@1498590631:ref:refs/heads/main`.
   11. Select **Add**.

   Entra refuses a GitHub Actions credential without the two IDs. GitHub gives each organization
   and repository a number that never changes and is never used again, so another repository that
   later takes the name `brand` can't sign in as the app. GitHub already puts the IDs in this
   repository's subject, so there's nothing to turn on in GitHub. The IDs aren't secrets. To check
   them, run this in a terminal signed in to the GitHub CLI (`gh auth login`), or ask the agent:

   ```powershell
   gh api repos/ACCESKenyaOrg/brand --jq '.owner.id, .id'
   ```

   Expected: `365297173` (the organization), then `1498590631` (the repository).

7. Don't create a client secret. GitHub proves to Microsoft, run by run, that the workflow is this
   repository's on `main`, and nothing else can. A client secret would be one more secret to guard
   and to renew.

#### B3. Grant the app this site alone, then remove Graph Explorer's consent (about 10 minutes)

Done on 2026-12-15. Graph Explorer, signed in as you, makes the one grant.

1. Sign in to Graph Explorer:
   1. Open <https://developer.microsoft.com/graph/graph-explorer>.
   2. Select **Sign in** at the top right, and sign in as the Microsoft 365 admin. Microsoft allows
      the grant only to a SharePoint or Global Administrator who is also a member of the site: as
      its owner (B1), you are. If the sign-in window offers **Consent on behalf of your
      organization**, leave it unticked.

2. Consent for your own account to **Sites.FullControl.All**. The **Modify permissions** tab lists
   only the permissions for the query in the address box, so put the site's address there first:
   1. Paste the address from step 3, part 2, into the address box.
   2. Select the **Modify permissions** tab, beside **Request body**.
   3. Find **Sites.FullControl.All** and select **Consent**. If it isn't listed, select your
      profile picture at the top right, then **Consent to permissions**; search for
      `Sites.FullControl.All` and select **Consent** there.
   4. In Microsoft's window, leave **Consent on behalf of your organization** unticked, so it covers
      your account only, and select **Accept**. If Microsoft refuses without it, tick it, select
      **Accept**, and do step 7 later.

3. Find the site's ID:
   1. Keep **GET** and **v1.0**.

   2. Paste this into the address box:

      ```text
      https://graph.microsoft.com/v1.0/sites/acceskenya.sharepoint.com:/sites/BrandGuide
      ```

   3. Select **Run query**.

   4. Expected: in the response, `"webUrl"` is `https://acceskenya.sharepoint.com/sites/BrandGuide`.

   5. Copy the value of `"id"`: three parts separated by commas. Keep it only for step 4: it's one
      of the IDs that never go in the repository.

4. Make the grant:
   1. Change **GET** to **POST**.

   2. Set the address to `https://graph.microsoft.com/v1.0/sites/SITE-ID/permissions`, with the ID
      from step 3 in place of `SITE-ID`.

   3. In **Request body**, paste this, with the Application (client) ID from B2, step 4, in place
      of `CLIENT-ID`:

      ```json
      {
        "roles": ["write"],
        "grantedToIdentities": [
          { "application": { "id": "CLIENT-ID", "displayName": "ACCES brand publisher" } }
        ]
      }
      ```

   4. Select **Run query**. Expected: **Created - 201**, with `"roles": ["write"]` in the response.

5. Check it:
   1. Change **POST** back to **GET**, on the same address.
   2. Select **Run query**. Expected: exactly one permission, for "ACCES brand publisher", with the
      role `write`.

6. On **Modify permissions** (or in **Consent to permissions**, under your profile picture), select
   **Unconsent** beside **Sites.FullControl.All**, if it's offered. If it says you don't have the
   permissions, do step 7.

7. Only if you ticked **Consent on behalf of your organization** (at sign-in or in step 2), or step
   6 said you don't have the permissions:
   1. Open <https://entra.microsoft.com> and select **Entra ID → Enterprise apps**.
   2. Select **Graph Explorer**, then **Permissions**, then the **Admin consent** tab.
   3. If **Sites.FullControl.All** isn't listed there, the consent isn't the organization's: stop,
      and tell the agent what step 6 said.
   4. If it's listed but you didn't tick **Consent on behalf of your organization** in this setup,
      someone gave it before you, and it isn't yours to remove: stop, and tell the agent.
   5. If it's listed and **⋯** beside it offers **Revoke permission**, select that, then **Yes**,
      and stop.
   6. If there's no **Revoke permission** (there was none on 2026-12-12, for the website's
      backups), the only way to remove it is to remove Graph Explorer from the organization:
      **Unconsent** can't remove an organization-wide consent. That removes every consent anyone
      has given Graph Explorer, so if anyone else at ACCES uses it, stop and tell the agent.
      Otherwise, select **Properties**, in Graph Explorer's menu.
   7. Select **Delete**.
   8. Select **Yes**. Graph Explorer and its consents are gone for everyone in the organization. It
      comes back only if someone signs in to Graph Explorer again.

The role is `write` because the publisher uploads files and makes pages. **Never give the app
`owner`, `manage` or `fullcontrol`**, not even if Microsoft refuses the pages (B5): then the
publisher puts only the files on the site, and that's the plan. The publisher never deletes
anything.

#### B4. GitHub: Actions, the Microsoft values, the alerts and `main` (about 10 minutes)

Done on 2026-12-15, except step 1, part 4, and step 4, which are still to do.

1. Set up Actions:
   1. Open <https://github.com/ACCESKenyaOrg/brand/settings/actions> (on the repository,
      **Settings → Actions → General**).
   2. Under **Actions permissions**, select **Allow all actions and reusable workflows**, or
      **Allow ACCESKenyaOrg, and select non-ACCESKenyaOrg, actions and reusable workflows** with
      `actions/checkout@*, actions/setup-node@*, actions/upload-artifact@*, actions/download-artifact@*`
      in the box. Select **Save** below it.
   3. Under **Workflow permissions**, keep **Read repository contents and packages permissions**.
      Each job asks for the little more it needs.
   4. **Still to do:** under **Approval for running fork pull request workflows from
      contributors**, select **Require approval for all external contributors**, then **Save**
      below it. From then on, a pull request from anyone who isn't a member of ACCESKenyaOrg runs
      nothing until you've looked at it: on the pull request, select **Files changed** and read the
      change (watch for any change in `.github/workflows/`), then select **Awaiting approval**, then
      **Approve workflows to run**.
   5. If these settings are greyed out, the organization decides them: make the same choices at
      <https://github.com/organizations/ACCESKenyaOrg/settings/actions>.

2. Add the Microsoft values, as "GitHub's secrets and variables", above, says:
   1. Secret `AZURE_TENANT_ID`: the Directory (tenant) ID (B2, step 4).
   2. Secret `AZURE_CLIENT_ID`: the Application (client) ID (B2, step 4).
   3. Variable `SHAREPOINT_SITE_URL`: `https://acceskenya.sharepoint.com/sites/BrandGuide`. Until
      it's set, the publish job skips itself, and a merge only builds and posts the Release.

3. Have GitHub email you when a workflow fails:
   1. Open <https://github.com/settings/notifications>.
   2. Under **System → Actions**, choose **Email**.
   3. Tick **Only notify for failed workflows**.

   This is a setting of your GitHub account, so if you set it for the website, it's already on.
   GitHub emails whoever started the run: for a merge, whoever merged it.

4. **Still to do:** protect `main`, so nothing is merged into it until its checks pass. Do this once
   the guide is on `main`: from then on, nothing reaches `main` but a pull request.
   1. Open <https://github.com/ACCESKenyaOrg/brand/settings/rules> (on the repository, **Settings →
      Rules → Rulesets**).
   2. Select **New ruleset**, then **New branch ruleset**.
   3. In **Ruleset Name**, type `Protect main`.
   4. Change **Enforcement status** from **Disabled** to **Active**.
   5. Leave **Bypass list** empty, so the rules hold for you too.
   6. Under **Target branches**, select **Add target**, then **Include default branch**.
   7. Under **Branch rules**, keep **Restrict deletions** and **Block force pushes** ticked.
   8. Tick **Require a pull request before merging**, and set **Required approvals** to **0**. You
      open and merge your own pull requests, and GitHub doesn't let you approve your own.
   9. Tick **Require status checks to pass**. Select **Add checks**, type `Verify`, and select it
      (or the **+** beside the box): it's the **Checks** workflow's job. Don't add **Build the guide
      and the kit**: it runs only when a pull request changes what it builds, so a pull request
      that changes only this README would wait for it forever.
   10. Select **Create**.
   11. Expected: **Rulesets** lists `Protect main` as **Active**. On the next pull request,
       **Merge pull request** stays grey until **Checks / Verify** has a green tick.

**Why the secrets are safe in a public repository:** GitHub never gives a repository's secrets to a
pull request from a fork, and the publisher's credential (B2, step 6) accepts a run on `main` in
this repository alone. A pull request's run only builds (section 4). Step 1, part 4 makes a
stranger's pull request wait for you before it runs at all.

### After the first publish (about 30 minutes)

#### B5. Read the first publish (about 5 minutes)

1. Open the run:
   1. Open <https://github.com/ACCESKenyaOrg/brand/actions> (the repository's **Actions** tab), then
      select **Publish the brand guide** in the left menu.
   2. Select the run for the first merge into `main` (or for your **Run workflow**).
   3. Expected: green ticks on **Build the guide and the kit**, **Publish to SharePoint** and **Post
      the release**. If one has a red ✗, see section 6.

2. Read the summary, on the run's page under **Publish to SharePoint summary**. Expected, with the
   libraries' own addresses:

   ```text
   Published to SharePoint

   Libraries (README, B8 asks for these addresses):

   - Logos: https://acceskenya.sharepoint.com/sites/BrandGuide/Logos (made by the publisher)
   - Templates: https://acceskenya.sharepoint.com/sites/BrandGuide/Templates (made by the publisher)
   - Guide: https://acceskenya.sharepoint.com/sites/BrandGuide/Guide (made by the publisher)
   - Canva kits: https://acceskenya.sharepoint.com/sites/BrandGuide/Canva%20kits (already there)

   Files uploaded: 161

   SharePoint pages: published (8)
   ```

   "already there" in place of "made by the publisher" means the library was made by hand (part 4).
   `Canva kits` always says "already there": the publisher never makes it, and you have made it
   already. The number of files grows if the logo pack, the colours or the Canva kits do: by two for
   each Canva kit.

3. Check the site:
   1. Open <https://acceskenya.sharepoint.com/sites/BrandGuide/SitePages/brand-home.aspx>.
      Expected: the guide's home page, "ACCES brand guide", with the logo and links to the seven
      other pages.
   2. Select the gear (**Settings**), then **Site contents**. Expected: **Logos**, **Templates**,
      **Guide** and **Canva kits** are listed.

4. **If a library couldn't be made, or `Canva kits` isn't there:** the run is red, and its
   **Publish** step ends `SharePoint refused to create the library "…" (HTTP 403 …). Make it by
   hand (README, B5), then run again.` or `The library "Canva kits" isn't on the site. Make it by
   hand (README, B5), then run again.` When it's `Canva kits`, the run stopped before it changed
   anything on the site.
   1. On the site, select the gear (**Settings**), then **Site contents**. Note which of `Logos`,
      `Templates`, `Guide` and `Canva kits` are missing.
   2. For each of `Logos`, `Templates` and `Guide` that's missing, make it by hand:
      1. Select **+ New**, then **Document library**, then **Blank library**.
      2. In **Name**, type its name exactly: `Logos`, `Templates` or `Guide`.
      3. Leave **Description** empty, and select **Create**.
      4. Put nothing in it.
   3. If `Canva kits` is missing, don't make a new one yet. A new library has a new address, which
      breaks every link you've already sent to volunteers. Try these, in this order:
      1. **If it was renamed,** it's in **Site contents** under another name. Open it, select the
         gear (**Settings**), then **Library settings**. If a panel opens, select **More library
         settings**. Then select **List name, description and navigation**. In **Name**, type
         `Canva kits` exactly, and select **Save**. Its address doesn't change.
      2. **If it was deleted,** restore it: in **Site contents**, select **Recycle bin**, tick
         `Canva kits`, and select **Restore**. Its files, its marker and your links come back.
      3. **Only if neither works,** make it by hand, as in step 2 above, with the name
         `Canva kits`. Then send volunteers the new links. If its address isn't
         `https://acceskenya.sharepoint.com/sites/BrandGuide/Canva%20kits`, tell a developer: the
         guide's link to it uses that address (`SITE_ADDRESS` in `scripts/kit.ts`).
   4. Run the publish again: on **Publish the brand guide** (part 1), select **Run workflow**, keep
      **Branch: main**, and select **Run workflow**.
   5. Expected: a green run, with "already there" beside each library you made or put back.

5. **If the pages were refused:** the run is green, but the summary ends
   `SharePoint pages: refused (HTTP 403 …). Microsoft doesn't let Sites.Selected with write make
   pages here, so only the files were published. See README, B5.` Every file is in its library;
   only the pages are missing. **Don't grant the app more permission.** Instead, put a short welcome
   on the site's own home page, once:
   1. Copy the PDF's address: on the site, select the gear (**Settings**), then **Site contents**,
      then **Guide**. Hover over `ACCES brand guide.pdf`, select **⋯** (Show actions), then **Copy
      link**. Paste it into Notepad for now.

   2. Open the site's home page, <https://acceskenya.sharepoint.com/sites/BrandGuide>, and select
      **Edit** at the top right.

   3. Hover where the welcome should go, select the **+** that appears (**Add a new web part**), and
      choose **Text**.

   4. Type this into the text box, or paste it:

      ```text
      Welcome to the ACCES Brand Guide.

      Here's how ACCES and the ACCES Foundation look and sound, and the files to use.

      The brand guide (PDF): all our rules for the logo, colours, type, writing and photos.
      Logos: every version of our logo, ready to use.
      Templates: our PowerPoint template, our letterheads and our email signatures.

      Outside ACCES? Our public brand kit has the same files:
      https://github.com/ACCESKenyaOrg/brand/releases/latest

      Questions or suggestions: info@acceskenya.org
      ```

   5. Make the links. Select the words `The brand guide (PDF)`, then **Link** in the text toolbar
      (or press **Ctrl+K**), paste the PDF's address, and select **Save**. Do the same for `Logos`
      and `Templates`, with their libraries' addresses from the summary (part 2).

   6. Select **Republish** at the top right. Expected: the home page shows the welcome, and each of
      its three links opens.

   The PDF carries every rule, so nobody misses anything. Skip B6: there's no `brand-home.aspx`.

#### B6. Make the guide's home the site's home page (about 2 minutes)

Done on 2026-12-31: `brand-home.aspx` is the site's home page.

Only if the pages were published (B5).

1. On the site, select the gear (**Settings**), then **Site contents**, then **Site Pages**.
2. Hover over `brand-home.aspx`, select **⋯** (Show actions), then **Make homepage**.
3. Expected: <https://acceskenya.sharepoint.com/sites/BrandGuide> opens on "ACCES brand guide".
4. Optionally, add the eight pages to the site's menu:
   1. Select **Edit** at the end of the menu, at the top of the site.
   2. For each page, select **+**, then **Link**. In **Address**, paste the page's address, such as
      `https://acceskenya.sharepoint.com/sites/BrandGuide/SitePages/brand-logo.aspx`. In **Display
      name**, type its title, such as `Logo`. Select **OK**.
   3. Select **Save**.

The site's old home page stays in **Site Pages**, as the publisher never deletes. Leave it, or
delete it by hand.

#### B7. The colours in the Brand Center (about 10 minutes)

Done on 2026-12-31. Step 4 is written as the theme designer really works.

1. Open <https://acceskenya.sharepoint.com/sites/BrandGuide/_layouts/15/BrandCenter.aspx>. As the
   site's owner (B1), you can manage the Brand Center.

2. Add the ten colours. For each one in the table:
   1. Select **Brand colors**, then **+ Add a color**.
   2. In **Hex**, type its code.
   3. Type its name exactly as in the table.
   4. Turn **Visible** on.
   5. Save it.

   | Name | Hex |
   | --- | --- |
   | Leaf Orange | `#da572b` |
   | Deep Leaf | `#b4441e` |
   | Soft Leaf | `#f1a07f` |
   | Brand Charcoal | `#414042` |
   | Charcoal Pressed | `#2c2b2d` |
   | Warm Slate | `#5e4f49` |
   | Paper | `#ffffff` |
   | Peach 50 | `#fdf1ea` |
   | Peach 100 | `#fbe3d6` |
   | Peach 200 | `#f6ccb6` |

   Check each one before you save it: the Brand Center can't delete a colour. A wrong one can only
   be changed: select it, then change its **Name**, **Color** or **Visible**.

3. Expected: **Brand colors** lists the ten, each one visible.

4. Make the theme:
   1. In the Brand Center, open its branding for **SharePoint** (not **Viva Connections**), and
      select **+ New theme**.
   2. Select **+ Add color** for each of these five brand colours, in this order: Deep Leaf, Peach
      50, Peach 100, Brand Charcoal and Soft Leaf. The first colour you add becomes the theme's
      primary colour, so Deep Leaf goes first. Paper can't be added: white is built in.
   3. The designer makes two combinations with Paper for each colour, grouped under that colour.
      Removing a colour's last combination removes the colour too, so add before you remove. Each
      group ends with one combination, background then accent:
      - Deep Leaf's group: Paper, with Deep Leaf (one of the two the designer made)
      - Brand Charcoal's group: Paper, with Brand Charcoal (one of the two the designer made)
      - Peach 50's group: Peach 50, with Deep Leaf (new)
      - Peach 100's group: Peach 100, with Brand Charcoal (new)
      - Soft Leaf's group: Brand Charcoal, with Soft Leaf (new)
   4. In the Peach 50, Peach 100 and Soft Leaf groups, select **+ New combination** and make the
      new one. In a combination, you can switch which colour is the background and which the
      accent.
   5. Remove all the other combinations, so only these five are left.
   6. Name the theme `ACCES`, and save it.

   Peach 100 isn't paired with Deep Leaf. Deep Leaf on Peach 100 is 4.51:1, only just at the
   contrast limit (the Colour page), and the designer's contrast check warns about it. SharePoint
   sets each pair's text colour itself, black or white, from the background. Leaf Orange isn't an
   accent, because white text on it fails the contrast check at small sizes (the Colour page). Brand
   fonts aren't used: they need a public CDN, which anyone on the internet can read from, and Office
   uses Microsoft's own fonts anyway.

5. Use the theme on this site:
   1. On the Brand Guide site, select the gear (**Settings**), then **Change the look**, then
      **Theme**.
   2. Select **ACCES**, then **Save**.
   3. Expected: the site's header and buttons in the ACCES colours.

The theme is the whole organization's: any site owner at ACCES can choose **ACCES** in **Change the
look**.

#### B8. Templates in File → New, logos in the picture picker (about 15 minutes)

A SharePoint administrator does this step, after B5.

Done on 2026-12-31, from the owner's Windows laptop: `Get-SPOOrgAssetsLibrary` lists `Templates`
as `OfficeTemplateLibrary` and `Logos` as `ImageDocumentLibrary`, each with the private CDN.

Steps 2–5 need Windows: the SharePoint Online Management Shell runs only there. (On a Mac or Linux
computer, PnP.PowerShell in PowerShell 7 can do the same, but needs an app registration of its own
in Entra; its steps aren't written.)

Register only `Templates` and `Logos`. **Don't register `Canva kits`** as an organization assets
library: its kits are only for people who open the Brand Guide site, and they aren't Office
templates or pictures to pick.

1. Open the Brand Center (B7, step 1), and look for a way to add organization asset libraries. If
   there isn't one, skip this step and do steps 2–5, in PowerShell. If there is:
   1. Add the `Templates` library as Office templates, with its address from B5's summary.
   2. Add the `Logos` library as images, with its address from B5's summary.
   3. If it asks about a CDN (content delivery network), keep the private one. **Never choose a
      public one**: anyone on the internet can read a public CDN's files.
   4. Expected: the Brand Center lists both as organization asset libraries, `Templates` for Office
      templates and `Logos` for images. If it refuses one, or lists only one, stop and tell the
      agent: don't add them again in PowerShell.
   5. Skip steps 2–5, which do the same in PowerShell, and go on at step 6.

2. Open Windows PowerShell 5.1: in the Start menu, type `Windows PowerShell` and open it (not
   PowerShell 7).

3. Check Microsoft's requirement first: **Everyone except external users** must have **Read** on
   the Brand Guide site (B1, step 2 checks it). Then run these lines one at a time, as some ask a
   question first. If B5's summary gave other addresses for the two libraries, put each one, in
   quotes, in place of `"$site/Templates"` or `"$site/Logos"`.

   ```powershell
   Install-Module -Name Microsoft.Online.SharePoint.PowerShell -Scope CurrentUser
   Update-Module -Name Microsoft.Online.SharePoint.PowerShell
   Connect-SPOService -Url https://acceskenya-admin.sharepoint.com -UseSystemBrowser $true
   $site = 'https://acceskenya.sharepoint.com/sites/BrandGuide'
   Add-SPOOrgAssetsLibrary -LibraryUrl "$site/Templates" -OrgAssetType OfficeTemplateLibrary
   Add-SPOOrgAssetsLibrary -LibraryUrl "$site/Logos" -OrgAssetType ImageDocumentLibrary
   Get-SPOOrgAssetsLibrary
   ```

   - `Install-Module` may ask to install the NuGet provider, and whether to trust `PSGallery`: type
     `Y` and press Enter each time. If the module is already installed, skip that line.
     `Update-Module` brings it up to date.
   - `Connect-SPOService` opens Microsoft's sign-in in your web browser: sign in as a SharePoint or
     Global Administrator. ACCES's administrator signs in with a passkey, so keep
     `-UseSystemBrowser $true`: it lets you use one, including from your phone by its QR code.
     Without it, Microsoft's old sign-in window opens, and it can't use passkeys.
   - If `Add-SPOOrgAssetsLibrary` asks to turn on a CDN (content delivery network) for the library,
     accept the private one it offers. **Never choose a public one**, and never add
     `-CdnType Public`: anyone on the internet can read a public CDN's files.

4. Expected: `Get-SPOOrgAssetsLibrary` lists both libraries, `Templates` as
   `OfficeTemplateLibrary` and `Logos` as `ImageDocumentLibrary`. Don't paste what it prints
   anywhere public: it shows the libraries' IDs.

5. Close the session: run `Disconnect-SPOService`.

6. Wait. Microsoft's conditions, as on the guide's Templates page:
   - **Desktop apps:** Word and PowerPoint, with Microsoft 365 Apps version 2002 or later. ACCES
     is on Microsoft 365 Business Standard, which includes them, so **File → New** works there.
   - **PowerPoint on the web:** no. Its **Office Template Library** needs an Office 365 E3 or E5
     licence, which ACCES doesn't have.
   - **Word on the web:** never.
   - **Timing:** up to 24 hours before the templates appear.
   - People also need to be able to read ACCES's main SharePoint site,
     <https://acceskenya.sharepoint.com>.

7. Expected, within a day:
   1. In PowerPoint on your computer, **File → New**, the tab with ACCES's name shows **ACCES
      presentation**. In Word, it shows the two letterheads.
   2. On a SharePoint page, adding a picture, **Your organization** shows the Logos library.

**The templates on the web, through + New.** On the web, the templates aren't in **File → New**
for ACCES (step 6). Instead, on 2026-12-31, the owner added the three Office templates to the
`Templates` library's **+ New** menu. Anyone who can edit the site can start a document from one in
a web browser (the guide's Templates page, "Using the templates on the web"). Everyone else at
ACCES can only read the site, so they don't see **+ New**.

As the site's owner, to add a template to **+ New** again, for example after it changes:

1. Download the template file from the `Templates` library: select **⋯** beside it, then
   **Download**. Don't use the public brand kit's copy: its name has hyphens, and **+ New** takes
   its name from the file.
2. In the `Templates` library, select **+ New**, then **+ Add template**, and upload the file. If it
   asks whether to replace the one already there, select **Replace**.
3. Expected: **+ New** offers it by its name, such as `ACCES letterhead`.

These are copies: a publish doesn't change them. When a template changes, add it again after the
publish.

To use one:

1. In the `Templates` library, select **+ New**, then the template.
2. Word on the web may ask "The document you are trying to open is a template. Would you like to
   open and edit as a standard document?" Select **Yes**: that's expected, and it opens a new
   document.
3. The new document is saved in the `Templates` library, where everyone at ACCES can open it. Move
   it before you type anything private: select **⋯** beside it, then **Move to**.

## 6. When a publish fails

GitHub emails you when a run fails (B4, step 3).

1. Open the run: select the link in GitHub's email, or, in the repository, select **Actions**, then
   **Publish the brand guide**, then the run with the red ✗.
2. Select the job with the red ✗: **Build the guide and the kit**, **Publish to SharePoint** or
   **Post the release**.
3. Select its step with the red ✗ (**Build**, **Publish** or **Release**), and read its last lines.
   A publish that stops also writes its line in the run's summary, under "SharePoint publish
   stopped". No message holds a secret: each names a step and a code, such as an HTTP status or
   Microsoft's sign-in number (`AADSTS…`).
4. Find the message in the table below, and do what it says. Before replacing a credential, check
   that the message really points at it. When it doesn't say, tell the agent.
5. Run it again: on **Publish the brand guide**, select **Run workflow**, keep **Branch: main**, and
   select **Run workflow**. A publish that stopped partway is safe to run again: it replaces what
   it had uploaded, and goes on.

| The run shows | What it means | What to do |
| --- | --- | --- |
| `Microsoft sign-in: HTTP 400` naming `AADSTS70021`, `AADSTS700211`, `AADSTS700212` or `AADSTS700213` | Microsoft found no federated credential that matches this run (`700213`: its subject; `700211`: its issuer; `700212`: its audience). Either the run wasn't on `main`, or the credential names another organization, repository, ID or branch. | Run it from **Branch: main**. If it was, check the credential (B2, step 6): its subject must read `repo:ACCESKenyaOrg@365297173/brand@1498590631:ref:refs/heads/main`. If the organization or repository has been renamed, put the new name in the credential: the IDs stay. |
| `Microsoft sign-in: HTTP …` naming `AADSTS700016` or `AADSTS90002` | No such app in that directory (`700016`), or no such directory (`90002`). | Check `AZURE_CLIENT_ID` and `AZURE_TENANT_ID` against the app's **Overview** (B2, step 4), and replace the wrong one (B4, step 2). |
| `GitHub's token: HTTP …` | GitHub didn't give the job its token for Microsoft. | Run it again later. If it keeps failing, tell the agent. |
| `Missing AZURE_TENANT_ID: a repository secret, in the step's env`, or the same for `AZURE_CLIENT_ID` | The secret is missing or empty. | Add it (B4, step 2). |
| `The SharePoint site's address must be https://NAME.sharepoint.com/sites/SITE (or /teams/SITE)` | `SHAREPOINT_SITE_URL` is mistyped. | Replace it with `https://acceskenya.sharepoint.com/sites/BrandGuide` (B4, step 2). |
| `open site: HTTP 404` | There's no site at `SHAREPOINT_SITE_URL`. | Check the variable (B4, step 2): it must be `https://acceskenya.sharepoint.com/sites/BrandGuide`. |
| `open site`, `list libraries`, `check …`, `create folder …` or `upload …`, with `HTTP 401` or `HTTP 403` (often `accessDenied`) | Microsoft signed the app in, but it can't reach the site: the site's grant may be gone, or `Sites.Selected` may have lost its admin consent. | Check the grant: sign in to Graph Explorer and consent again (B3, steps 1–2), find the site's ID (B3, step 3), and run **GET** on the address from B3, step 4, part 2, expecting what B3, step 5 expects; then remove the consent (B3, steps 6–7). Make the grant again (B3) only if it's gone. Check that **API permissions** shows "Granted for …" (B2, step 5). If both are right, tell the agent the line. Never grant more than `write`. |
| `SharePoint refused to create the library "…" (HTTP 403 …). Make it by hand (README, B5), then run again.` | The app may write on the site, but not make a library there. | Make that library, and any other that's missing, by hand (B5, part 4). Then run it again. |
| `The library "Canva kits" isn't on the site. Make it by hand (README, B5), then run again.` | The publisher never makes `Canva kits`: the owner made it by hand. It has been renamed or deleted. The run stopped before it changed anything. | Don't make a new one yet: its address would change, and every link already sent to volunteers would break. If it was renamed, rename it back to exactly `Canva kits`. If it was deleted, restore it from **Site contents**, then **Recycle bin**: its files, its marker and the links come back (B5, part 4, has the steps). Only if neither works, make it by hand (B5, part 4), send volunteers the new links, and tell a developer if its address isn't `https://acceskenya.sharepoint.com/sites/BrandGuide/Canva%20kits`: the guide's link uses it. Then run it again. |
| `The library "…" holds files the publisher didn't put there, so it won't touch it.` | A library of that name holds files, but not the publisher's mark, `_published-from-github.txt`. | Delete nothing. If the mark was deleted from the publisher's own library, restore it: on the site, select **Settings**, then **Site contents**, then **Recycle bin**; tick `_published-from-github.txt` and select **Restore**. Then run it again. If the library is someone else's, tell the agent. |
| `A page named brand-….aspx exists that the publisher didn't make: rename or delete it by hand, then run again.` | A page of that name is in **Site Pages**, without the publisher's mark in its description. | Open it. If it's someone else's page, rename it (**Site Pages**, **⋯**, **Rename**). If it's an old copy of the publisher's page whose description was changed by hand, delete it (**⋯**, **Delete**). Then run it again. If it was `brand-home.aspx`, do B6 again afterwards. |
| `SharePoint pages: refused (HTTP 403 …). … See README, B5.`, in a green run | Microsoft doesn't let the app make pages with `Sites.Selected` and `write`. Every file was published. | Not a failure. The first time, do B5, part 5. Never grant more permission. |
| `create page …`, `update page …` or `publish page …`, with `HTTP 403`, in a red run | Microsoft refused a page after it had taken others, so it isn't the refusal above. | Run it again. If it fails again, tell the agent the line. |
| `create page brand-….aspx: HTTP 409` | The page exists already: an earlier try made it, but Microsoft's answer was lost. | Run it again: the next run finds the page by its mark and updates it. |
| `upload …: HTTP 200 (badResponse, N bytes of M)`, or `HTTP 201` | SharePoint's copy is N bytes, not the M sent. | Run it again. If it fails the same way, tell the agent the line. |
| `HTTP 429`, `HTTP 503` or `HTTP 504` | SharePoint was busy. The job had already waited and tried again, up to five times. | Run it again later. |
| `no answer`, `badResponse` or `interrupted` | The network failed, or SharePoint's answer was cut off or wasn't what the job expected. These aren't tried again. | Run it again. If it keeps failing, tell the agent the line. |
| `HTTP 507` | ACCES's SharePoint storage is full. | Free space, or add storage, in the Microsoft 365 admin center. Then run it again. |
| `pages/….md links to …, which …`, or another line starting `pages/….md:` | A page breaks one of the rules in section 3, "What a page may hold". The line says which. | Change the page as the line says, in a new pull request. |
| `Converting pages/….md: pandoc exited with code …` | pandoc couldn't convert that page. It stops at any warning. | Look at the page's last change for something pandoc can't read, and undo it, or ask a developer. |
| `Making the Word copy: pandoc exited with code …` | pandoc couldn't make the Word copy. | Run it again. If it fails again, ask a developer. |
| `Printing the PDF: chrome exited with code …`, or `chrome didn't finish (…)` | Chrome couldn't print the PDF, or took more than 10 minutes. | Run it again. If it fails again, ask a developer. |
| `The PDF has N pages: the guide needs at least 9.` | The PDF came out too short: a page lost its text, or the print stopped partway. | Check the last change. If it's right, ask a developer. |
| `The PDF's page size is …, not US Letter ([0 0 612 792]).` | The PDF isn't Letter size. | Ask a developer: `guide/print.css` has changed. |
| `The PDF doesn't use Bricolage Grotesque and Figtree: the fonts didn't load.` | Chrome printed the PDF with a stand-in font. | Ask a developer: `guide/fonts/` or `guide/print.css` has changed. |
| **Post the release** has a red ✗ | The public kit wasn't posted or updated. SharePoint isn't affected. | Run it again. If it fails again, tell the agent the last lines of its **Release** step. |
| The run fails at once, saying an action `is not allowed to be used in ACCESKenyaOrg/brand` | The repository's Actions settings don't allow one of the workflows' actions. | Allow it (B4, step 1, part 2). |
| **Publish to SharePoint** is skipped (grey) in a run on `main`, though **Build the guide and the kit** is green | `SHAREPOINT_SITE_URL` isn't set, so the job doesn't run. (After a failed build, it never runs; on a pull request, neither.) | Add the variable (B4, step 2). |
| Anything else, such as `A file operation failed (…)` or `Missing GitHub's token for Microsoft: …` | Something the table doesn't cover: often a change to the code or the workflows. | Run it again. If it fails again, tell the agent the line. |

## 7. The credentials

"GitHub's secrets and variables" (section 5) has where to add, replace or remove a GitHub secret or
variable.

| Name | Where it lives | What it allows | Expiry | How to replace it |
| --- | --- | --- | --- | --- |
| `AZURE_TENANT_ID` and `AZURE_CLIENT_ID` | GitHub repository secrets | They name ACCES's directory and the publisher app, and open nothing alone. They're secrets to keep Entra's IDs out of this public repository and its logs. | None | Copy them from the app's **Overview** (B2, step 4), and replace the secret. |
| `SHAREPOINT_SITE_URL` | GitHub repository variable | Not a secret: the Brand Guide site's address. Setting it turns publishing to SharePoint on. | – | B4, step 2. Remove it to pause publishing to SharePoint: the public kit still posts. |
| The Entra app **ACCES brand publisher**, and its federated credential `github-brand-main` | Entra admin center, **App registrations** | `Sites.Selected`, with `write` on the Brand Guide site alone (B3). Only workflows on `main` in `ACCESKenyaOrg/brand` can sign in as it, matched by the organization's and repository's IDs as well as their names. | No secret, no expiry | Nothing to renew. If the organization or repository is renamed, put the new name in the credential (B2, step 6): its IDs stay. To cut it off, delete the credential. |
| The Graph Explorer consent, **Sites.FullControl.All** | Graph Explorer: your account's consent, or the whole organization's if it was given on its behalf | Full control of every site, as you | Removed in B3, steps 6–7 | None should remain: in **Entra ID → Enterprise apps**, Graph Explorer is gone (B3, step 7), or its **Permissions** don't list **Sites.FullControl.All**. |
| The run's own `GITHUB_TOKEN` | Made by GitHub for each job, and ended with it | Reading the repository. In **Publish to SharePoint** alone, asking GitHub for the sign-in token Microsoft trusts (B2, step 6). In **Post the release** alone, writing the repository's contents, to post the Release. | The end of its job | Nothing to do. |

`AZURE_CLIENT_SECRET` isn't used: the federated credential takes its place (B2, step 7).

## 8. Later, optional

Two more places could carry the brand. Neither is needed for the guide, and both change what
everyone at ACCES sees, so they're the owner's call, for later:

- **Microsoft 365's header theme:** the logo and colours in the bar at the top of every Microsoft
  365 page. A Global Administrator sets it in the Microsoft 365 admin center: **Settings → Org
  settings → Organization profile → Custom themes**. Its logos are in this repository (section 9).
- **Entra's sign-in branding:** a background, a logo and a line of text on Microsoft's sign-in page.
  It's in the Entra admin center: **Entra ID → Custom Branding**, then **Company branding**. It
  needs one of the licences Microsoft lists there, and its pictures have their own sizes, so none
  are in this repository yet.

## 9. Microsoft 365's top-bar logos

Microsoft 365's header theme (section 8) loads its logos from a public address, so the owner keeps
them in this repository:

| File | Its address | Microsoft 365's setting |
| --- | --- | --- |
| `assets/microsoft-365/acces-m365-topbar-logo.png` | `https://raw.githubusercontent.com/ACCESKenyaOrg/brand/main/assets/microsoft-365/acces-m365-topbar-logo.png` | **Default logo** |
| `assets/microsoft-365/acces-m365-topbar-logo-dark-mode.png` | `https://raw.githubusercontent.com/ACCESKenyaOrg/brand/main/assets/microsoft-365/acces-m365-topbar-logo-dark-mode.png` | **Alternate logo** (for Microsoft 365's dark themes) |

- **Where they go:** in the Microsoft 365 admin center, **Settings → Org settings → Organization
  profile → Custom themes**, then the theme, then its **Logos** tab: paste each address into its
  setting, and select **Save**. Both logos have a dark tree, so keep the bar a light colour, such
  as Peach 50 (`#fdf1ea`).
- **They work only from `main`.** Each address opens a file once it's on `main`, not before.
- **Never move, rename or delete these two files.** Microsoft 365 loads them from that exact
  address, so a moved file is a broken logo at the top of every Microsoft 365 page. The checks
  (`tests/microsoft-365.test.ts`) fail if either one moves.

## 10. For developers

- **Node 26** (`.nvmrc`). The scripts are TypeScript that Node runs directly, by stripping the
  types: there's no compile step, and no package at run time.

- **Set up:** `npm ci --ignore-scripts`.

- **Check:** `npm run verify` runs Biome (format and lint, with warnings as errors), rumdl (this
  README and the pages), `tsc --noEmit` and the tests (`node --test`). It must pass with no errors
  and no warnings. No rule is turned off, and there's no `biome-ignore` or `@ts-` comment: fix the
  cause. The **Checks** workflow runs it on every push to `main` and every pull request.
  `npm run format` applies Biome's and rumdl's fixes.

- **Build:** `npm run build` (`node scripts/build.ts`) needs pandoc and Chrome (or Edge). `PANDOC`
  and `CHROME` give their commands, when they aren't `pandoc` and `google-chrome`. On Windows, with
  Edge:

  ```powershell
  $env:PANDOC = 'C:\path\to\pandoc.exe'
  $env:CHROME = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
  npm run build
  ```

  It writes `dist/guide/` (the PDF and the Word copy), `dist/kit/` (the eight kit files),
  `dist/preview/` (open `index.html`) and `dist/sharepoint/pages.json` (the page models). It checks
  the PDF: at least 9 pages, US Letter, and both Bricolage Grotesque and Figtree in use, since
  Chrome falls back to another font without a word. Its first line is pandoc's version, since the
  pandoc in GitHub's runs (Ubuntu's) may not be yours.

- **Publish:** `node scripts/publish.ts` runs only in the **Publish to SharePoint** job, which alone
  can ask GitHub for its sign-in token for Microsoft. Don't run it on your computer.

- **The development packages** are installed only in the **Checks** job, which holds no credentials,
  with `npm ci --ignore-scripts`. The build, publish and release jobs install nothing. The owner's
  rule: ask him before adding any package. `package-lock.json` must fetch every package from
  `registry.npmjs.org`.

  | Package | Why |
  | --- | --- |
  | `typescript` | The type check (`tsc --noEmit`) of the scripts Node runs: Node strips the types without checking them. |
  | `@types/node` | Node's own types, which `tsc` needs to check the scripts. |
  | `@biomejs/biome` | Format and lint of the scripts, tests, CSS and JSON, with warnings as errors. |
  | `rumdl` | Lint and format of the Markdown people edit: the pages and this README. |

- **Rules the code keeps:** an error names a step and a code, never a credential, a value from a
  file or a path on the runner, since the job's log is public. Paths are built with `node:path`, so
  the tests pass on Windows and Linux. A test fixture that must look private (an email, a phone, an
  ID) is built from parts, as the privacy scan reads the tests too.

- **Workflows:** every action is pinned to a full commit SHA. `tests/workflows.test.ts` checks each
  workflow's permissions, triggers and steps, and **Workflow lint** runs actionlint on every change
  to them. A push that changes only this README, the tests or the Checks workflow doesn't start
  **Publish the brand guide**: select **Run workflow** if one must.

- **The publisher's messages** name this README's steps B5 and B8 (`scripts/publish.ts`): keep their
  numbers.

- **Add a Canva kit:** it takes one commit, with no change to the code.
  1. In `assets/canva-kits/`, make a folder named as SharePoint should show it, such as
     `Holiday postcard`.
  2. Put the kit's two files in it, under the names they were delivered with: one PDF of steps and
     one ZIP of files. Never rename them: the steps name both files, and the owner sends people
     links to them.
  3. In `pages/templates.md`, under `## Canva kits`, add a line that starts with the folder's name
     in bold, and says what the kit is for: `- **Holiday postcard:** …`.

  That's all. The publisher finds the folder by itself and uploads it to the Canva kits library,
  and the checks fail if a folder has no line on the page, a line has no folder, or the folder
  holds anything but its PDF and its ZIP. The kit is in this public repository, so check that its
  files hold nothing private (section 1): the checks read the ZIP's text files and the PDF's
  author and links. The kit never goes in the Release: `tests/build.test.ts` checks its files
  aren't in the public brand kit, and `.gitattributes` keeps them out of GitHub's "Source code"
  downloads.
