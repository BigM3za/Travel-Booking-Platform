# `blog/`: Blog & community

**Owner: Member 8.** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** BLG-01, BLG-02, BLG-03, BLG-04, BLG-05, BLG-06, BLG-07, BLG-08, BLG-09, BLG-10, BLG-12, A-50 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `POST /api/posts`
- `GET /api/posts`
- `GET /api/posts/mine`
- `GET /api/posts/:id`
- `PATCH /api/posts/:id`
- `DELETE /api/posts/:id`
- `POST /api/posts/:id/comments`
- `PATCH /api/comments/:id`
- `DELETE /api/comments/:id`
- `POST /api/posts/:id/like`
- `DELETE /api/posts/:id/like`
- `POST /api/posts/:id/images`
- `DELETE /api/posts/:id/images/:imageId`
- `GET /api/tags/:tag/posts`
- `GET /api/authors/:id`

## Schemas

- Post
- Comment
- Like

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/content-moderation.md`

## Status

All mandatory blog requirements done (BLG-01 to BLG-10, BLG-12). Post and comment moderation handlers: `blog-moderation.ts`.

## Notes

- Route order: `/posts/mine` before `/posts/:id`.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
