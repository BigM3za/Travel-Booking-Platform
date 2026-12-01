# Blog, Community & Moderation (Member 8)

**Module:** `backend/src/blog/` (posts, comments, likes) and `backend/src/moderation/` (reports)
**Requirements so far:** BLG-01 to BLG-10, BLG-12
**Assumptions:** A-50, A-800 to A-805
**Status:** the whole blog is done. Reports and admin moderation (GEN-09, GEN-10) come next.

---

## 1. How it works, in plain English

A registered traveller writes a **post**: a title, a body and up to 5 tags. They can save it as a **Draft**, which only they can see, or **Publish** it so everyone can read it.

- **Creating** (`POST /api/posts`): the post is stored with its author's id. A published post gets a `publishedAt` date, which is the date shown on it.
- **The public list** (`GET /api/posts`): anyone, even a guest, can browse published posts, newest first, 10 per page, and filter by tag (`?tag=egypt`). Each item shows the title, author name, date, a short excerpt, tags, the first image and the like and comment counts.
- **The post page** (`GET /api/posts/:id`): the full post with its author, images, like count and comments in the order they were written. Logged-in users also see whether they liked it.
- **My posts** (`GET /api/posts/mine`): the author sees all their posts, drafts included, with status, dates and counts. `?status=DRAFT` shows only drafts.
- **Editing and deleting** (`PATCH` and `DELETE /api/posts/:id`): only the author. Editing can change the title, body and tags, and can publish a draft or unpublish a post. Deleting removes the post together with its comments, likes and image files.

**Comments and likes** (BLG-05 to BLG-07):
- `POST /api/posts/:id/comments` adds a comment (1 to 500 characters) to a published post. The post page lists comments oldest first.
- `PATCH` and `DELETE /api/comments/:id`: only the person who wrote the comment, not even the post's author.
- `POST /api/posts/:id/like` likes a post; a second like is refused with 409. `DELETE /api/posts/:id/like` removes it. Both return the new like count.

**Finding posts** (BLG-08, BLG-09, BLG-12):
- `GET /api/tags/:tag/posts` lists the published posts with a tag, which is what a click on a tag shows.
- `GET /api/posts?q=luxor` searches the title, the tags and the author's name. The most liked and commented posts come first; on a tie, the newest.
- `GET /api/authors/:id` is an author's public page: name, join date, published posts and public itineraries.

**Images** (BLG-10): `POST /api/posts/:id/images` uploads one JPG or PNG (max 5 MB) to your post, up to 5 per post. `DELETE /api/posts/:id/images/:imageId` removes it and deletes the file.

**Who sees what:**

| Post | Guest / other user | Author | Admin |
|---|---|---|---|
| Published | ✅ | ✅ | ✅ |
| Draft | ❌ 404 | ✅ | ✅ |
| Hidden by an admin (GEN-10) | ❌ 404 | ✅ | ✅ |
| Author account deactivated (A-50) | ❌ 404 | n/a | ✅ |

## 2. Key design decisions and why

1. **Tags are a list of strings inside the post, not a separate collection.** A tag has nothing of its own except its name, so a Tag collection would only add a join. A multikey index on `tags` answers "posts with tag X" quickly. A schema setter stores tags trimmed, lowercase and without duplicates, so "Egypt " and "egypt" are the same tag.
2. **Comments and likes are separate collections.** A post can get unlimited comments, and each comment is edited, reported and hidden on its own. Putting them inside the post would make the document grow without limit. The post keeps `likeCount` and `commentCount`, so lists don't have to count every time.
3. **Hidden is not the same as deactivated.** An admin hiding a post sets `isHidden`. A deactivated author's posts are filtered out by checking the author's account status. If both used the same flag, reactivating an account would un-hide posts an admin had hidden (A-50).
4. **404 for drafts, 403 for public posts.** If you try to edit someone else's *draft*, you get 404, so you can't even learn that it exists. If you try to edit a *published* post you can already see, you get 403 `NOT_POST_AUTHOR`, which is clearer (A-802).
5. **Delete uses a transaction.** The post, its comments and its likes are deleted together, or not at all. Image files are removed only after the transaction succeeds, so a failed delete never loses images.
6. **Only travellers write posts (A-800).** The Excel lists "Registered User" as the actor. Admins manage content through the moderation endpoints instead, the same rule Member 7 uses for itineraries (A-56).
7. **Likes can't be double-counted, even under load (BLG-06).** The `likes` collection has a unique index on `{ postId, userId }`. Inserting the like and adding 1 to the post's `likeCount` happen in one transaction, so if the insert fails (a duplicate), the count doesn't change. Ten parallel likes by the same user give exactly one like.
8. **Counters live on the post.** `likeCount`, `commentCount` and `interactionScore` (likes + comments) are stored on the post and changed with `$inc` in the same transaction as the like or comment. Lists and search can then sort by popularity without counting anything (A-803).
9. **Search uses an escaped regular expression, not the text index.** The Excel asks for keyword matching in the title, tags *or author name*. Author names live in the users collection, so we find the matching authors first and then search posts by title, tag or author. A regex also finds parts of words ("karn" finds "Karnak"), which a text index does not. The keyword is escaped, so typing `.*` searches for those characters instead of matching everything (A-804).
10. **The 5-image limit holds even for two uploads at once.** The image is added with one conditional update, "push only if there is no 5th image yet", so two parallel uploads can't create a sixth. If the update fails, the file just saved is deleted again.
11. **The author page only reads Member 7's itineraries.** It uses the same rules as their public search (PUBLIC, not hidden), and never writes to that collection.
12. **Shared building blocks.** Lists use the team's `ListQueryDto` and `paginate()` (the `{ items, page, limit, total, totalPages }` envelope). Errors use the global error shape. Login and roles come from Member 2's `@Roles()` and `@CurrentUser()`.

## 3. Questions a TA is likely to ask

**Q1. How do you stop someone from editing another person's post?**
The service loads the post and compares `post.authorId` with the logged-in user's id from the JWT cookie. The id is never taken from the request body: an `authorId` field in the body is rejected as unknown (400). If the ids differ, you get 403 for a public post or 404 for a draft.

**Q2. Can a guest see drafts?**
No. Public queries always filter `status: PUBLISHED, isHidden: false`. Only the author and admins can open a draft by id. Everyone else gets 404.

**Q3. What happens to comments and likes when a post is deleted?**
They are deleted in the same MongoDB transaction as the post, so nothing is left pointing at a post that no longer exists. The test "deletes the post with its comments and likes" checks this, and also checks that another post's comments and likes are untouched.

**Q4. How are the tag limits (5 tags, 30 characters) enforced?**
Twice. The DTO rejects bad input with 400 before it reaches the database (`@ArrayMaxSize(5)`, `@MaxLength(30, { each: true })`), and the Mongoose schema validates it again as a safety net.

**Q5. Why does the list show an excerpt and not the full body?**
BLG-02 and BLG-09 ask for title, author, date and excerpt in lists, and sending full bodies would make the list slow. The excerpt is the first 200 characters, cut at a word boundary (A-801).

**Q6. If I unpublish and republish a post, does the date change?**
No. `publishedAt` is set the first time a post is published and kept afterwards (A-802).

**Q7. What does a post look like after its author deactivates their account?**
It disappears from public lists and its page returns 404 (A-50), but it is not deleted, and `isHidden` is not touched. If the account is reactivated, the posts come back.

**Q8. What stops a user from liking a post twice by clicking very fast?**
The unique index `{ postId, userId }` in MongoDB. Even if 10 requests arrive at the same moment, the database accepts only one insert; the others fail with a duplicate-key error, which we turn into 409 `ALREADY_LIKED`. The like count is changed in the same transaction as the insert, so it can't go up for a like that failed. The concurrency tests prove it: 10 parallel likes from one user give exactly 1 like, and 8 users liking at once give a count of exactly 8.

**Q9. Can the post's author delete rude comments on their post?**
No. BLG-07 lets users edit and delete only their own comments. The post author can report the comment, and an admin can hide or delete it (GEN-10).

**Q10. How is search ordered?**
By interaction score (likes + comments) from high to low; posts with the same score are ordered newest first. The score is stored on the post and updated with every like and comment, so the database can sort on it with an index.

**Q11. What happens if I search for something that matches nothing?**
You get a normal `200` response with `items: []` and `total: 0`. An empty result isn't an error (GEN-04); the frontend shows "no results".

**Q12. How did you test it?**
`backend/test/e2e/blog-posts.e2e-spec.ts` (posts) and `blog-comments-likes.e2e-spec.ts` (comments and likes) and `blog-discovery.e2e-spec.ts` (tags, search, images, author page) have 55 end-to-end tests. They run against an in-memory MongoDB replica set (never Atlas) and cover every acceptance criterion plus the failures: 401 for guests, 403 for the wrong role or user, 404 for drafts, 400 for bad input and unknown sort fields.

---

## Frontend: blog, comments, likes, reports and moderation (Milestone 2)

**Pages:** `/blog`, `/blog/tags/[tag]`, `/blog/[id]`, `/authors/[id]`, `/blog/new`, `/blog/[id]/edit`, `/blog/mine`, `/admin/reports`
**Code:** `frontend/app/blog/`, `frontend/app/authors/`, `frontend/app/admin/reports/`, `frontend/components/blog/`, `frontend/components/moderation/`
**Assumptions:** A-807, A-808, A-809
**Tests:** `frontend/tests/unit/blog-utils.test.ts`, `frontend/tests/unit/moderation-utils.test.ts` (npm test), `frontend/e2e/blog.spec.ts` (Playwright, in-memory backend)

### How it works, in plain English

- **Reading.** `/blog` lists published posts, newest first. The search box sends `?q=` (title, tags or author name) and `?tag=` in the URL, so a search result can be shared and is rendered on the server. Clicking a tag opens `/blog/tags/<tag>`. Clicking an author opens `/authors/<id>` with their posts and public itineraries.
- **A post page** (`/blog/[id]`) is cached (ISR, 60 seconds): the first visitor makes the server render it, everyone after gets the saved copy. Because it is shared, it is fetched without anyone's cookies. Once the browser knows who is logged in, the like button and comments reload with the user's cookies to show "Liked" and their own comments.
- **Writing.** `/blog/new` has a title, the story, comma-separated tags (shown as they will be saved: lowercase, no duplicates, at most 5 of 30 characters) and up to 5 photos. "Save draft" keeps it private; "Publish" makes it public. Photos are uploaded right after the post is created, because the upload endpoint needs the post's id.
- **Managing.** `/blog/mine` shows every post of mine with Draft, Published and "Hidden by an admin" badges. `/blog/[id]/edit` edits the text and tags, publishes or moves back to drafts, adds and removes photos, previews the post and deletes it after a confirmation.
- **Reporting.** The `ReportButton` opens a dialog asking for a reason (required, up to 500 characters) and sends `POST /api/reports`. Guests are sent to log in first; staff and the content's own author don't see it.
- **Moderation.** `/admin/reports` shows the open reports with the reporter, reason and a preview. The admin can dismiss, hide or delete (each confirmed, with an optional note that goes in the audit log). Closed reports can still unhide, hide or delete the content.

### Key design decisions and why

1. **ISR for the post and author pages, SSR for everything else.** Posts and author pages are public, read far more than they change, and need SEO, so caching them is the right trade-off. Search results, tag pages and private lists depend on the URL or on who is asking, so they are rendered on every request.
2. **The cached page never holds private data.** It uses `publicFetch` (no cookies). Per-viewer data (`likedByMe`, own hidden comments, the Edit button) is loaded in the browser afterwards. Otherwise one user's view could be served to everyone.
3. **Changes show immediately.** A 60-second cache would let a hidden post stay visible for up to a minute. After the backend accepts a change, the browser calls a small server function that calls `revalidatePath` for the post page (and the author page), so the next visitor gets a fresh copy (A-808).
4. **Drafts and hidden posts are 404 on the public page.** The author sees them on `/blog/mine` and in the editor, which are server-rendered with their own cookies (A-807). This is how "hidden content disappears from public pages; the author still sees it" works with a cached page.
5. **One shared `ReportButton`.** Members 5 and 7 pass `targetType`, `targetId` and `ownerId`; the button handles login, the reason form, field errors and the "already reported" case the same way everywhere.
6. **The browser checks are only for convenience.** Every rule (length limits, tags, ownership, roles, one like per user, one report per user) is enforced by the backend, and its error messages are shown next to the right field or in the dialog.

### Questions a TA is likely to ask

**Q1. Why is `/blog/[id]` ISR and not SSR?**
A published post is the same for every reader and changes rarely. ISR serves a cached HTML page (fast, good for search engines) and regenerates it at most every 60 seconds. `generateStaticParams` returns `[]`, so nothing is built at build time; each post is rendered on its first visit and then cached.

**Q2. If the page is cached, how does it know whether I liked the post?**
It doesn't. The cached HTML has no user data. `PostInteractions` is a client component: once the AuthProvider knows you are logged in, it calls `GET /api/posts/:id` with your cookies and gets `likedByMe`, the current count and the comments you may see.

**Q3. An admin hides a post. Does it stay visible for up to a minute?**
No. After the backend confirms, the admin's browser calls `revalidateBlogPages`, a server function that runs `revalidatePath('/blog/<id>')` and refreshes the author pages. The next request renders the page again, gets 404 from the backend and shows "Post not found". The Playwright test checks exactly this.

**Q4. How does the author still see their hidden post?**
`/blog/mine` and `/blog/[id]/edit` are SSR pages that call the backend with the author's cookies (`serverFetch`). The backend returns hidden posts to their author, so the editor shows a red "Hidden by an admin" notice and a preview.

**Q5. Could someone edit another person's post by opening `/blog/<id>/edit`?**
The page compares the post's `authorId` with the logged-in user and sends anyone else to `/forbidden`. Even if they bypassed the page, `PATCH /api/posts/:id` answers 403 because the backend checks the owner (BLG-04).

**Q6. Why is the author page's "Show more" button client-side instead of `?page=2`?**
An ISR page cannot read the query string without becoming dynamic. Page 1 is in the cached HTML; further pages are fetched in the browser from `GET /api/authors/:id?page=`.

**Q7. What happens if I report the same comment twice?**
The backend's unique index refuses it with 409 `ALREADY_REPORTED`. The button shows that message and changes to "Reported".

**Q8. How do the tags work in the form?**
You type them separated by commas. The form shows what will be saved (`#egypt #luxor (2/5)`) and refuses more than 5 tags or a tag longer than 30 characters. The backend applies the same rules and stores them lowercase without duplicates.
