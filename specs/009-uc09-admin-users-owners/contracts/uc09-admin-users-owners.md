# API Contract — UC-09 (`009-uc09-admin-users-owners`)

## Endpoints (`@Role(UserRole.ADMIN) @Audience('cms')`)
- `GET /admin/users?page&limit&role&status&search` — paginated user list with profile (`UC-09.1`).
- `PATCH /admin/users/:id/status` — `{ status: UserStatus, reason?: string }`; blocks self-lock (`400`), emits `session.revoked` when `BLOCKED`, stages user notification (`UC-09.2`).
- `GET /admin/owners` — enriched with latest `application` (`businessName`, `businessAddress`, `identityDocUrl`, `description`, `rejectReason`, `reviewedBy`, `reviewedAt`) (`UC-09.3`).
- `PATCH /admin/owners/:userId/status` — requires `rejectReason` when `status === 'rejected'` (`400`), persists `rejectReason` on `tb_owner_application`, notifies applicant (`UC-09.4`).
- `GET /admin/owners/:userId/revocation`, `POST /admin/owners/:userId/revoke` — removing the owner role (`UC-09.5`): [owner-revocation-api.md](../../021-revoke-owner-role/contracts/owner-revocation-api.md).
