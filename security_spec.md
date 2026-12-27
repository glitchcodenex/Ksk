# IDENTITY//ZERO — Security Specification & Threat Invariants

## 1. Data Invariants
1. **No Private Keys in Persistence**: Private ECDSA P-256 keys reside exclusively as non-extractable `CryptoKey` objects in browser IndexedDB. Firestore stores only public JWKs and SHA-256 fingerprints.
2. **RBAC Integrity**: Authoritative roles live in `/roles/{uid}`. Only a `super_admin` (or the verified bootstrapped owner email `santa2d43@gmail.com` with `email_verified == true`) can create or modify role assignments.
3. **PII Isolation**: Email addresses live exclusively in `/users/{uid}` (strictly readable only by the owning UID or admin). Public `/participants/{participantId}` and `/certificates/{certificateId}` contain no email, phone, address, or government ID.
4. **Certificate Immutability**: Once issued, certificates cannot be silently overwritten or deleted; only `ca`/`super_admin` can transition `status` to `revoked` or `superseded` with a linked `revocationRef`.
5. **Challenge Single-Use**: Proof-of-possession challenges cannot be reopened after reaching `consumed`, `expired`, or `failed`.
6. **Mutual Connection Integrity**: Only participant A or B may read a connection record. Once `mutual`, neither party may alter `canonicalPayload`, `signatureA`, or `signatureB`; they may only transition status to `removed` or `blocked`.
7. **Append-Only Audit Trail**: `/auditEvents/{eventId}` forbids `update` and `delete` for all clients, preserving the SHA-256 hash chain for tamper evidence.
8. **Strict Timestamp Integrity**: `createdAt` and `updatedAt` are enforced against `request.time`.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Self-Role Escalation**: Authenticated participant attempts `setDoc('/roles/{ownUid}', { role: 'super_admin' })` → `PERMISSION_DENIED`.
2. **Unverified Admin Spoof**: Token carries `email: 'santa2d43@gmail.com'` with `email_verified: false` → `PERMISSION_DENIED`.
3. **PII Blanket Read**: Non-owner requests `get('/users/{otherUid}')` → `PERMISSION_DENIED`.
4. **Private Key Leakage Field**: Participant creates `/keys/{keyId}` including shadow field `privateJwk` (`hasOnly` check) → `PERMISSION_DENIED`.
5. **Self-Certified Issuance**: Participant attempts `setDoc('/certificates/{id}', { status: 'valid' })` → `PERMISSION_DENIED`.
6. **Silent Certificate Tamper**: CA attempts to modify `canonicalPayload` or `issuerSignature` on an existing certificate → `PERMISSION_DENIED`.
7. **Challenge Replay**: Participant updates a `consumed` challenge back to `issued` → `PERMISSION_DENIED`.
8. **Application Self-Approval**: Applicant creates `/applications/{id}` with `status: 'approved'` → `PERMISSION_DENIED`.
9. **Mutual Connection Tamper**: Participant B updates `signatureA` or `canonicalPayload` when approving → `PERMISSION_DENIED`.
10. **Audit Event Deletion**: Admin or user attempts `deleteDoc('/auditEvents/{id}')` → `PERMISSION_DENIED`.
11. **ID Poisoning**: Write with 200-char or invalid regex document ID (`isValidId`) → `PERMISSION_DENIED`.
12. **Client Timestamp Spoof**: Create with backdated client `createdAt` instead of `request.time` → `PERMISSION_DENIED`.

## 3. Architectural Limitation Note
On Google-hosted Starter Tier Firebase projects, the Firebase Admin SDK cannot write to Firestore via IAM. Therefore:
- Firestore Security Rules enforce RBAC, ownership, immutability, schema validity, and state transitions.
- Real ECDSA P-256 signature verification, challenge issuance/HMAC validation, and optional server-side CA signing execute in the Express `/api/*` backend using Node.js `crypto` (and offline CA signing is supported when `ISSUER_PRIVATE_JWK` is not set on the server).
- Firestore rules cannot execute ECDSA verification natively; never trust client-submitted `verified=true` flags without server verification receipts or independent client Web Crypto verification.
