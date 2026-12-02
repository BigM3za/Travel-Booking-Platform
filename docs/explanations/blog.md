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
