import React, { useState, useCallback, useEffect } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminUser } from '../../../shared/ipc-contracts';

interface RegisterModalProps {
  onRegistered: (user: AdminUser) => void;
  onCancel: () => void;
}

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  employeeId?: string;
  credential?: string;
  birthdate?: string;
  age?: string;
  sex?: string;
  fullAddress?: string;
}

function getErrorDetails(error: unknown): { code?: string; message?: string } {
  if (typeof error !== 'object' || error === null) return {};

  const code = 'code' in error && typeof error.code === 'string' ? error.code : undefined;
  const message = 'message' in error && typeof error.message === 'string' ? error.message : undefined;
  return { code, message };
}

function computeAge(birthdate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdate)) return null;
  const bd = new Date(birthdate);
  if (isNaN(bd.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - bd.getFullYear();
  if (
    today.getMonth() < bd.getMonth() ||
    (today.getMonth() === bd.getMonth() && today.getDate() < bd.getDate())
  ) {
    age--;
  }
  return age;
}

function validateForm(
  fields: Record<string, string>,
  confirmPassword: string,
  calculatedAge: number | null
): FieldErrors {
  const errors: FieldErrors = {};

  if (!fields.name.trim()) errors.name = 'Full name is required';

  if (fields.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) {
    errors.email = 'Enter a valid email address';
  }

  if (!fields.password) {
    errors.password = 'Password is required';
  } else if (fields.password.length < 10) {
    errors.password = 'Password must be at least 10 characters';
  }

  if (fields.password !== confirmPassword) {
    errors.confirmPassword = 'Passwords do not match';
  }

  if (!fields.employeeId) {
    errors.employeeId = 'Employee ID is required';
  } else if (!/^\d{6}$/.test(fields.employeeId)) {
    errors.employeeId = 'Employee ID must be exactly 6 digits';
  }

  if (!fields.credential) {
    errors.credential = 'Enrollment credential is required';
  } else if (!/^\d{10}$/.test(fields.credential)) {
    errors.credential = 'Enrollment credential must be exactly 10 digits';
  }

  if (!fields.birthdate) {
    errors.birthdate = 'Birthdate is required';
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.birthdate)) {
    errors.birthdate = 'Use YYYY-MM-DD format';
  } else if (calculatedAge === null) {
    errors.birthdate = 'Invalid birthdate';
  } else if (calculatedAge < 18) {
    errors.age = 'You must be at least 18 years old';
  }

  if (!fields.sex) errors.sex = 'Please select your sex';

  if (!fields.fullAddress.trim()) {
    errors.fullAddress = 'Full address is required';
  } else if (fields.fullAddress.trim().length < 8) {
    errors.fullAddress = 'Address must be at least 8 characters';
  }

  return errors;
}

export const RegisterModal: React.FC<RegisterModalProps> = ({ onRegistered, onCancel }) => {
  const [fields, setFields] = useState({
    name: '',
    email: '',
    password: '',
    employeeId: '',
    credential: '',
    birthdate: '',
    sex: '',
    fullAddress: '',
  });
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const api = (window as unknown as { adminApi?: AdminApi }).adminApi;

  // Age is calculated in the renderer for display and validation; the backend validates it independently.
  const calculatedAge = computeAge(fields.birthdate);

  const setField = (key: keyof typeof fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setFields((prev) => ({ ...prev, [key]: e.target.value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) onCancel();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isLoading, onCancel]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!api) return;

      setServerError(null);
      const fieldErrors = validateForm(fields, confirmPassword, calculatedAge);
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length > 0 || calculatedAge === null) return;

      setIsLoading(true);
      try {
        const result = await api.register({
          name: fields.name.trim(),
          email: fields.email.trim().toLowerCase(),
          password: fields.password,
          confirmPassword: confirmPassword,
          credential: fields.credential.trim(),
          employeeId: fields.employeeId.trim(),
          birthdate: fields.birthdate,
          age: calculatedAge,
          sex: fields.sex as 'male' | 'female' | 'other',
          fullAddress: fields.fullAddress.trim(),
        });
        onRegistered(result.user);
      } catch (err) {
        const { code, message } = getErrorDetails(err);
        // §H.6 / §G.x: enrollment error codes are passed verbatim — no client-side differentiation
        const enrollmentCodes = [
          'ENROLLMENT_NOT_FOUND',
          'ENROLLMENT_EXPIRED',
          'ENROLLMENT_REVOKED',
          'ENROLLMENT_CONSUMED',
          'INVALID_ENROLLMENT_CREDENTIAL',
          'EMPLOYEE_ID_IN_USE',
          'EMAIL_IN_USE',
          'ENROLLMENT_ALREADY_EXISTS',
        ];
        if (code === 'RATE_LIMITED') {
          setServerError('Too many registration attempts. Please wait before trying again.');
        } else if (code && enrollmentCodes.includes(code)) {
          // Server message is authoritative — pass verbatim (C-02 response policy)
          setServerError(message || 'Registration failed. Please check your enrollment credential.');
        } else {
          setServerError(message || 'Registration failed. Please check your details and try again.');
        }
      } finally {
        setIsLoading(false);
      }
    },
    [api, fields, confirmPassword, calculatedAge, onRegistered]
  );

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-modal-title"
    >
      <div className="modal-card">
        <div>
          <div className="modal-title" id="register-modal-title">
            Admin Registration
          </div>
          <div className="modal-subtitle">
            Register using your pre-issued 10-digit enrollment credential and 6-digit Employee ID.
          </div>
        </div>

        {serverError && (
          <div className="alert alert-error" role="alert" id="register-server-error">
            <span>✕</span>
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

          {/* Account Credentials */}
          <div className="form-section-title">Account Credentials</div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-name">Full Name <span className="required">*</span></label>
            <input id="reg-name" type="text" className={`input-field${errors.name ? ' error' : ''}`}
              value={fields.name} onChange={setField('name')} placeholder="Juan dela Cruz" disabled={isLoading} />
            {errors.name && <span className="form-error">{errors.name}</span>}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-email">Contact Email <span style={{ color: 'var(--text-muted, #94a3b8)', fontWeight: 400 }}>(optional)</span></label>
            <input id="reg-email" type="email" className={`input-field${errors.email ? ' error' : ''}`}
              value={fields.email} onChange={setField('email')} placeholder="you@example.com (optional)" disabled={isLoading} />
            {errors.email && <span className="form-error">{errors.email}</span>}
            {!errors.email && <span className="form-hint">Leave blank for email-free registration</span>}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-password">Password <span className="required">*</span></label>
            <div className="input-wrapper">
              <input id="reg-password" type={showPassword ? 'text' : 'password'}
                className={`input-field${errors.password ? ' error' : ''}`}
                value={fields.password} onChange={(e) => { setFields(p => ({ ...p, password: e.target.value })); setErrors(p => ({ ...p, password: undefined })); }}
                placeholder="Min. 10 characters" disabled={isLoading} autoComplete="new-password" />
              <button type="button" className="input-toggle-btn" onClick={() => setShowPassword(v => !v)} tabIndex={-1}>
                {showPassword ? '🙈' : '👁'}
              </button>
            </div>
            {errors.password && <span className="form-error">{errors.password}</span>}
            {!errors.password && <span className="form-hint">Minimum 10 characters</span>}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-confirm-password">Confirm Password <span className="required">*</span></label>
            <input id="reg-confirm-password" type={showPassword ? 'text' : 'password'}
              className={`input-field${errors.confirmPassword ? ' error' : ''}`}
              value={confirmPassword} onChange={(e) => { setConfirmPassword(e.target.value); setErrors(p => ({ ...p, confirmPassword: undefined })); }}
              placeholder="Re-enter password" disabled={isLoading} autoComplete="new-password" />
            {errors.confirmPassword && <span className="form-error">{errors.confirmPassword}</span>}
          </div>

          {/* Access Credentials */}
          <div className="form-section-title" style={{ marginTop: '4px' }}>Access Credentials</div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="reg-employee-id">Employee ID <span className="required">*</span></label>
              <input id="reg-employee-id" type="text" inputMode="numeric" maxLength={6}
                className={`input-field${errors.employeeId ? ' error' : ''}`}
                value={fields.employeeId}
                onChange={(e) => { setFields(p => ({ ...p, employeeId: e.target.value.replace(/\D/g, '').slice(0, 6) })); setErrors(p => ({ ...p, employeeId: undefined })); }}
                placeholder="6 digits" disabled={isLoading} />
              {errors.employeeId && <span className="form-error">{errors.employeeId}</span>}
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="reg-credential">Enrollment Credential <span className="required">*</span></label>
              <input id="reg-credential" type="text" inputMode="numeric" maxLength={10}
                className={`input-field${errors.credential ? ' error' : ''}`}
                value={fields.credential}
                onChange={(e) => { setFields(p => ({ ...p, credential: e.target.value.replace(/\D/g, '').slice(0, 10) })); setErrors(p => ({ ...p, credential: undefined })); }}
                placeholder="10 digits" disabled={isLoading} />
              {errors.credential && <span className="form-error">{errors.credential}</span>}
            </div>
          </div>

          {/* Personal Information */}
          <div className="form-section-title" style={{ marginTop: '4px' }}>Personal Information</div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="reg-birthdate">Date of Birth <span className="required">*</span></label>
              <input id="reg-birthdate" type="date" className={`input-field${errors.birthdate ? ' error' : ''}`}
                value={fields.birthdate} onChange={setField('birthdate')} disabled={isLoading} />
              {errors.birthdate && <span className="form-error">{errors.birthdate}</span>}
              {calculatedAge !== null && !errors.birthdate && (
                <span className="form-hint">Age: {calculatedAge} years old</span>
              )}
              {errors.age && <span className="form-error">{errors.age}</span>}
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="reg-sex">Sex <span className="required">*</span></label>
              <select id="reg-sex" className={`input-field${errors.sex ? ' error' : ''}`}
                value={fields.sex} onChange={setField('sex')} disabled={isLoading}>
                <option value="">Select…</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
              {errors.sex && <span className="form-error">{errors.sex}</span>}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-address">Full Address <span className="required">*</span></label>
            <input id="reg-address" type="text" className={`input-field${errors.fullAddress ? ' error' : ''}`}
              value={fields.fullAddress} onChange={setField('fullAddress')}
              placeholder="Street, Barangay, City, Province, ZIP" disabled={isLoading} />
            {errors.fullAddress && <span className="form-error">{errors.fullAddress}</span>}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={isLoading} id="register-cancel-btn">
              Cancel
            </button>
            <button id="register-submit-btn" type="submit"
              className={`btn btn-primary${isLoading ? ' btn-loading' : ''}`}
              disabled={isLoading || !api} aria-busy={isLoading}>
              {isLoading ? '' : 'Register Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
