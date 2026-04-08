/**
 * KYCService.js
 * Demo KYC storage — localStorage backed.
 * Manages seller profile, documents, and verification status.
 */

const KEY = 'dechta_kyc_profile';

export const STATUS = {
  DRAFT:                'DRAFT',
  PENDING_VERIFICATION: 'PENDING_VERIFICATION',
  APPROVED:             'APPROVED',
  REJECTED:             'REJECTED',
};

const DEFAULT = {
  profileDetails:  {},
  companyDetails:  {},
  bankDetails:     {},
  documents:       {},
  profileImage:    null,
  verificationStatus: STATUS.DRAFT,
  submittedAt:     null,
};

export const loadKYC = () => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULT, ...JSON.parse(raw) } : { ...DEFAULT };
  } catch { return { ...DEFAULT }; }
};

export const saveKYC = (data) => {
  localStorage.setItem(KEY, JSON.stringify(data));
  return data;
};

export const submitForVerification = (data) => {
  const updated = {
    ...data,
    verificationStatus: STATUS.PENDING_VERIFICATION,
    submittedAt: new Date().toISOString(),
  };
  return saveKYC(updated);
};

// ── Validation helpers ────────────────────────────────────────
export const validate = {
  aadhaar: (v) => /^\d{12}$/.test((v || '').replace(/\s/g, '')),
  pan:     (v) => /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test((v || '').toUpperCase()),
  gst:     (v) => /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test((v || '').toUpperCase()),
  ifsc:    (v) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test((v || '').toUpperCase()),
};

export const getInitials = (name) => {
  if (!name) return '?';
  return name.trim().split(' ').slice(0, 2).map(w => w[0].toUpperCase()).join('');
};
