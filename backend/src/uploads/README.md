# `uploads/`: Image uploads

**Owner: Member 1 (Team Leader).** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** GEN-08, A-13 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- None of its own; image endpoints live in the owning modules (Members 3, 5, 7, 8).

## Schemas

- None (images are embedded `ImageRef`s, see common/schemas)

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/shared-services.md (Phase 3)`

## Status

Done in Phase 3: `UploadsService` (`saveImage`, `deleteImageFile`, `assertImageCapacity`), `ImageUploadInterceptor`, `ApiImageUpload()`, and serving at `/uploads`, e2e tested. Usage: [shared-services.md](../../../docs/contracts/shared-services.md).

## Notes

- Files are stored under `backend/uploads/` (git-ignored) and served by URL.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
