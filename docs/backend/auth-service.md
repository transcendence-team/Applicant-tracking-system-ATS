# Auth & Identity Service (`auth-api`)

Spring Boot 3 / Java 21 microservice owning user accounts, authentication, RS256 JWT issuance, 42 Intra OAuth 2.0, email verification, password resets, and Admin user management.

- **Source directory:** `src/auth-service/` (package `com.ats.auth`)
- **Internal port:** `8080`
- **Public gateway prefix:** `/api/auth/`
- **Database:** `auth_db` (MongoDB 8, database `auth_service_db`)
- **Actuator metrics (internal only):** `GET http://auth-api:8080/actuator/prometheus`, `GET http://auth-api:8080/actuator/health`

---

## 1. Source Layout

| File | Responsibility |
| :--- | :--- |
| `src/AuthServiceApplication.java` | App entrypoint, `@EnableMongoAuditing`, BCrypt & RSA key beans, `seedAdminUser` runner, static `verifyToken()`, global `@RestControllerAdvice` error handler |
| `src/document/User.java` | MongoDB `users` document (`Persistable<UUID>`) |
| `src/document/AuthToken.java` | MongoDB `auth_tokens` document with TTL index (`expireAfter = "0s"`) |
| `src/repository/UserRepository.java` | `MongoRepository<User, UUID>` (`existsByEmail`, `findByEmail`, and aggregate `countBy...` queries for stats) |
| `src/repository/AuthTokenRepository.java` | Token lookup & invalidation for verification and password reset |
| `src/service/TokenService.java` | Secure token generation, SHA-256 hashing, and consumption |
| `src/service/EmailService.java` | Optional SMTP delivery for verification and password reset links |
| `src/api/Register.java` | `POST /api/auth/register` |
| `src/api/Login.java` | `POST /api/auth/login` |
| `src/api/VerifyEmail.java` | `POST /api/auth/verify-email`, `/resend-verification`, `/send-verification` |
| `src/api/OAuth42.java` | `GET /api/auth/oauth/42`, `POST /api/auth/oauth/42` |
| `src/api/PasswordReset.java` | `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` |
| `src/api/Me.java` | `GET / PATCH / DELETE /api/auth/me` |
| `src/api/ChangePassword.java` | `POST /api/auth/change-password` |
| `src/api/CreateUser.java` | `POST /api/auth/create-user` |
| `src/api/AccountManagement.java` | `GET /api/auth/users`, `GET / PATCH / DELETE /api/auth/users/{id}` |
| `src/api/UserStats.java` | `GET /api/auth/stats` |

---

## 2. REST API Reference

All protected endpoints expect `Authorization: Bearer <jwt>`. Errors return `{ "error": "<CODE>", "message": "<MSG>" }`.

### Public Authentication & Recovery

| Method & Path | Request Body | Success Response | Error Codes |
| :--- | :--- | :--- | :--- |
| `POST /api/auth/register` | `{ firstName, lastName, email, password }` (`password` ≥ 6 chars) | `201 Created` (`text/plain`): `"User registered successfully"` (assigns `ROLE_APPLICANT`; sends verification email if SMTP is configured) | `400 VALIDATION_FAILED`, `409 EMAIL_ALREADY_EXISTS` |
| `POST /api/auth/login` | `{ email, password }` | `200 OK`: `{ accessToken, tokenType: "Bearer", expiresIn }` (verifies `active`; email verification is **not** required to log in; updates `lastLoginAt`) | `400 VALIDATION_FAILED`, `401 INVALID_CREDENTIALS`, `403 ACCOUNT_DISABLED` |
| `POST /api/auth/verify-email` | `{ token }` | `200 OK` (`text/plain`): `"Email verified successfully"` | `400 VALIDATION_FAILED`, `400 INVALID_OR_EXPIRED_TOKEN`, `404 USER_NOT_FOUND` |
| `POST /api/auth/resend-verification` | `{ email }` | `200 OK` (`text/plain`): `"If an unverified account exists for this email, a verification link has been sent"` | `400 VALIDATION_FAILED` |
| `GET /api/auth/oauth/42` | — | `200 OK`: `{ url: "https://api.intra.42.fr/oauth/authorize?..." }` | — |
| `POST /api/auth/oauth/42` | `{ code }` | `200 OK`: `{ accessToken, tokenType: "Bearer", expiresIn }` (auto-creates `ROLE_APPLICANT` with `emailVerified: true` on first login) | `400 VALIDATION_FAILED`, `401 OAUTH_FAILED`, `403 ACCOUNT_DISABLED` |
| `POST /api/auth/forgot-password` | `{ email }` | `200 OK` (`text/plain`): `"If an account exists for this email, a password reset link has been sent"` | `400 VALIDATION_FAILED` |
| `POST /api/auth/reset-password` | `{ token, newPassword }` (`newPassword` ≥ 6 chars) | `200 OK` (`text/plain`): `"Password reset successfully"` | `400 VALIDATION_FAILED`, `400 INVALID_OR_EXPIRED_TOKEN`, `403 ACCOUNT_DISABLED`, `404 USER_NOT_FOUND` |

### Self-Service Identity (Bearer Token Required)

| Method & Path | Request Body | Success Response | Error Codes |
| :--- | :--- | :--- | :--- |
| `POST /api/auth/send-verification` | — | `200 OK` (`text/plain`): `"Verification email sent"` | `401 UNAUTHORIZED`, `403 ACCOUNT_DISABLED`, `404 USER_NOT_FOUND`, `409 EMAIL_ALREADY_VERIFIED` |
| `GET /api/auth/me` | — | `200 OK`: `User` JSON (`passwordHash` omitted via `@JsonIgnore`) | `401 UNAUTHORIZED`, `404 USER_NOT_FOUND` |
| `PATCH /api/auth/me` | Optional subset of `{ email, password, firstName, lastName, phone, location, linkedinUrl, githubUrl, portfolioUrl, bio, department, jobTitle }` (`password` required only when changing `email`, which resets `emailVerified = false`; external URLs allow `""` to clear, require `http://`/`https://` + host, and enforce `linkedin.com`/`*.linkedin.com` and `github.com`/`www.github.com`) | `200 OK`: Updated `User` JSON | `400 VALIDATION_FAILED`, `401 UNAUTHORIZED`, `401 INVALID_CREDENTIALS`, `404 USER_NOT_FOUND`, `409 EMAIL_ALREADY_EXISTS` |
| `DELETE /api/auth/me` | `{ password }` | `200 OK` (`text/plain`): `"User deleted successfully"` | `400 VALIDATION_FAILED`, `401 UNAUTHORIZED`, `401 INVALID_CREDENTIALS`, `404 USER_NOT_FOUND` |
| `POST /api/auth/change-password` | `{ currentPassword, newPassword }` (`newPassword` ≥ 6 chars) | `200 OK` (`text/plain`): `"Password changed successfully"` | `400 VALIDATION_FAILED`, `401 UNAUTHORIZED`, `401 INVALID_CREDENTIALS`, `404 USER_NOT_FOUND` |

### Admin & Staff User Management

| Method & Path | Allowed Roles | Request Body | Success Response | Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| `POST /api/auth/create-user` | `ROLE_ADMIN` | `{ firstName, lastName, email, password, role }` (`role`: `ROLE_APPLICANT \| ROLE_HR \| ROLE_ADMIN`) | `201 Created` (`text/plain`): `"User created successfully with role: <role>"` | `400 VALIDATION_FAILED`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `409 EMAIL_ALREADY_EXISTS` |
| `GET /api/auth/stats` | `ROLE_ADMIN`, `ROLE_HR` | — | `200 OK`: `{ total, active, disabled, emailVerified, emailUnverified, activeLast7d, activeLast30d, neverLoggedIn, newLast7d, newLast30d, byRole }` | `401 UNAUTHORIZED`, `403 FORBIDDEN` |
| `GET /api/auth/users` | `ROLE_ADMIN` | — | `200 OK`: `User[]` | `401 UNAUTHORIZED`, `403 FORBIDDEN` |
| `GET /api/auth/users/{id}` | `ROLE_ADMIN`, `ROLE_HR`, or self (`id === sub`) | — | `200 OK`: `User` JSON | `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 USER_NOT_FOUND` |
| `PATCH /api/auth/users/{id}` | `ROLE_ADMIN` | Optional `{ role, active, department, jobTitle }` | `200 OK`: Updated `User` JSON | `400 VALIDATION_FAILED`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 USER_NOT_FOUND` |
| `DELETE /api/auth/users/{id}` | `ROLE_ADMIN` | — | `200 OK` (`text/plain`): `"User deleted successfully"` | `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 USER_NOT_FOUND` |

---

## 3. MongoDB Collections (`auth_service_db`)

### `users`
- `id` (`UUID`, `_id`)
- `email` (`String`, unique index, normalized lowercase)
- `passwordHash` (`String`, BCrypt, `@JsonIgnore`)
- `role` (`ROLE_APPLICANT` | `ROLE_HR` | `ROLE_ADMIN`)
- `firstName`, `lastName` (`String`)
- `emailVerified` (`boolean`)
- Optional profile fields: `phone` (≤50), `location` (≤150), `linkedinUrl` (≤255), `githubUrl` (≤255), `portfolioUrl` (≤255), `bio`, `department` (≤100), `jobTitle` (≤100)
- `active` (`boolean`, default `true`)
- `lastLoginAt`, `createdAt`, `updatedAt` (`LocalDateTime`, audited via `@EnableMongoAuditing`)

### `auth_tokens`
- `id` (`UUID`, `_id`), `userId` (`UUID`)
- `tokenHash` (`String`, unique index — raw token is never persisted)
- `type` (`EMAIL_VERIFICATION` | `PASSWORD_RESET`)
- `expiresAt` (`Instant`, MongoDB TTL index `expireAfter = "0s"`)
- `used` (`boolean`, default `false`), `createdAt`

---

## 4. Startup Seeding & Environment Variables

On startup, `seedAdminUser` ensures an account exists for `ADMIN_EMAIL` (`ROLE_ADMIN`, `emailVerified: true`) using `ADMIN_PASSWORD`, and ensures any existing seeded admin is marked `emailVerified: true`.

| Variable | Purpose |
| :--- | :--- |
| `AUTH_DB_HOST`, `AUTH_DB_PORT`, `AUTH_DB_NAME`, `AUTH_DB_USER`, `AUTH_DB_PASS` | MongoDB connection (`authSource=admin`, `uuid-representation: standard`) |
| `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`, `JWT_EXPIRATION_MS` | Base64-encoded PKCS#8 private key, X.509 public key, token lifetime in ms (`7200000`) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seeded initial `ROLE_ADMIN` credentials |
| `FT_CLIENT_ID`, `FT_CLIENT_SECRET`, `FT_REDIRECT_URI` | 42 Intra OAuth 2.0 configuration (default redirect `https://localhost/login`) |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `APP_BASE_URL` | Optional SMTP credentials & base URL for verification/password-reset links |

---

## 5. Development Notes for Future Issues

- **Stateless JWT expiry on role/status change:** `PATCH /api/auth/users/{id}` updates MongoDB immediately, but existing JWTs keep their `role` claim until `exp`. Keep `JWT_EXPIRATION_MS` bounded or introduce token versioning/revocation if immediate invalidation is needed.
- **Cross-service delete cascade:** `DELETE /api/auth/me` and `DELETE /api/auth/users/{id}` currently delete only the MongoDB document. If implementing GDPR account deletion, also remove or anonymize the user's records in `ats_db`.
