import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PublicLayout, StatusNotice } from '../components/Layout';
import {
  fetchCertificateById,
  fetchIssuerKeys,
  fetchRevocations,
} from '../lib/firestoreService';
import { verifyCanonicalString } from '../lib/crypto';
import type { CertificateDoc, IssuerKeyDoc, RevocationDoc } from '../types/domain';

interface VerificationOutcome {
  cert: CertificateDoc;
  issuerKey: IssuerKeyDoc | null;
  signatureValid: boolean;
  revocation: RevocationDoc | null;
  checkedAt: string;
}

export function VerifyPage() {
  const [params] = useSearchParams();
  const [certId, setCertId] = useState(params.get('id') || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<VerificationOutcome | null>(null);

  const runVerify = async (targetId: string) => {
    const clean = targetId.trim();
    if (!clean) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const [cert, issuerKeys, revocations] = await Promise.all([
        fetchCertificateById(clean),
        fetchIssuerKeys(),
        fetchRevocations(),
      ]);
      if (!cert) {
        setError(`No certificate found with ID "${clean}".`);
        setLoading(false);
        return;
      }
      const issuerKey = issuerKeys.find((k) => k.keyId === cert.issuerKeyId) || null;
      const revocation =
        revocations.find((r) => r.targetType === 'certificate' && r.targetId === cert.certificateId) ||
        null;
      let signatureValid = false;
      if (issuerKey) {
        signatureValid = await verifyCanonicalString(
          issuerKey.publicJwk,
          cert.canonicalPayload,
          cert.issuerSignature
        );
      }
      setResult({
        cert,
        issuerKey,
        signatureValid,
        revocation,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification check failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const id = params.get('id');
    if (id) runVerify(id);
  }, [params]);

  return (
    <PublicLayout>
      <div className="max-w-4xl mx-auto px-6 py-16 space-y-10">
        <header className="pb-6 border-b border-[#232730]">
          <p className="text-xs font-mono text-[#C6A259] mb-2">Independent Public Verifier</p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">Verify a Certificate</h1>
          <p className="mt-3 text-sm text-[#9CA3AF] leading-relaxed">
            Checks the ECDSA P-256 issuer signature directly in your browser using the published
            issuer public key and checks the live revocation registry.
          </p>
        </header>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runVerify(certId);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            value={certId}
            onChange={(e) => setCertId(e.target.value)}
            placeholder="Enter certificate ID (e.g. CERT-...)"
            className="flex-1 px-4 py-3 bg-[#111317] border border-[#232730] font-mono text-sm text-[#E6E6E9]"
          />
          <button
            type="submit"
            disabled={loading || !certId.trim()}
            className="px-6 py-3 text-sm font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {loading ? 'Verifying...' : 'Verify'}
          </button>
        </form>

        {error && <StatusNotice tone="danger">{error}</StatusNotice>}

        {result && (
          <div className="space-y-6">
            <StatusNotice
              tone={
                result.cert.status === 'revoked' || result.revocation
                  ? 'danger'
                  : result.signatureValid
                    ? 'success'
                    : 'danger'
              }
              title={
                result.cert.status === 'revoked' || result.revocation
                  ? 'Certificate Revoked'
                  : result.signatureValid
                    ? 'Cryptographic Signature Valid'
                    : 'Signature Verification Failed'
              }
            >
              {result.cert.status === 'revoked' || result.revocation
                ? `This certificate was revoked${result.revocation ? ` (${result.revocation.reason})` : ''}. Historical signature status: ${result.signatureValid ? 'valid at signing time' : 'invalid'}.`
                : result.signatureValid
                  ? 'The ECDSA P-256 signature matches the exact canonical certificate bytes and the published issuer public key. Note: a valid signature verifies cryptographic integrity only — not independent real-world legal identity.'
                  : result.issuerKey
                    ? 'The signature does not match the canonical certificate payload and issuer public key.'
                    : 'The referenced issuer public key was not found in the published CA registry.'}
            </StatusNotice>

            <div className="border border-[#232730] bg-[#111317] divide-y divide-[#232730] text-sm">
              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <span className="text-xs font-mono text-[#6B7280]">Certificate ID</span>
                <span className="sm:col-span-2 font-mono text-[#DFC07D]">{result.cert.certificateId}</span>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <span className="text-xs font-mono text-[#6B7280]">Edition &amp; Type</span>
                <span className="sm:col-span-2 text-[#E6E6E9]">{result.cert.editionId} · {result.cert.certificateType}</span>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <span className="text-xs font-mono text-[#6B7280]">Participant</span>
                <span className="sm:col-span-2 text-[#E6E6E9]">
                  {result.cert.recipientDisplayName} <span className="font-mono text-xs text-[#6B7280]">({result.cert.participantId})</span>
                </span>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <span className="text-xs font-mono text-[#6B7280]">Participant Key Fingerprint</span>
                <span className="sm:col-span-2 font-mono text-xs break-all text-[#9CA3AF]">
                  {result.cert.participantFingerprint}
                </span>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <span className="text-xs font-mono text-[#6B7280]">Issuer Key &amp; Mode</span>
                <span className="sm:col-span-2 font-mono text-xs text-[#E6E6E9]">
                  {result.cert.issuerKeyId} · {result.cert.issuanceMode} signing
                </span>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <span className="text-xs font-mono text-[#6B7280]">Explicit Claims Attested</span>
                <ul className="sm:col-span-2 list-disc list-inside space-y-1 text-[#E6E6E9]">
                  {result.cert.claims.map((claim, idx) => (
                    <li key={idx}>{claim}</li>
                  ))}
                </ul>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <span className="text-xs font-mono text-[#6B7280]">Disclaimer</span>
                <span className="sm:col-span-2 text-xs text-[#9CA3AF] leading-relaxed">{result.cert.disclaimer}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
