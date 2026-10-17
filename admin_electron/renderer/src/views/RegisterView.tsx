import React, { useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminUser } from '../../../shared/ipc-contracts';
import { AdminAuthShell } from '../components/auth/AdminAuthShell';
import { PasswordField } from '../components/auth/PasswordField';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';

interface RegisterViewProps {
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
  const [year, month, day] = birthdate.split('-').map(Number);
  const dateOfBirth = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(dateOfBirth.getTime()) || dateOfBirth.toISOString().slice(0, 10) !== birthdate) return null;
  const today = new Date();
  let age = today.getFullYear() - year;
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) age--;
  return age;
}

function validateForm(fields: Record<string, string>, confirmPassword: string, calculatedAge: number | null): FieldErrors {
  const errors: FieldErrors = {};
  if (!fields.name.trim()) errors.name = 'Full name is required';
  if (fields.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) errors.email = 'Enter a valid email address';
  if (!fields.password) errors.password = 'Password is required';
  else if (fields.password.length < 10) errors.password = 'Password must be at least 10 characters';
  if (fields.password !== confirmPassword) errors.confirmPassword = 'Passwords do not match';
  if (!/^\d{6}$/.test(fields.employeeId)) errors.employeeId = 'Employee ID must be exactly 6 digits';
  if (!/^\d{10}$/.test(fields.credential)) errors.credential = 'Enrollment credential must be exactly 10 digits';
  if (!fields.birthdate) errors.birthdate = 'Date of birth is required';
  else if (calculatedAge === null) errors.birthdate = 'Enter a valid date of birth';
  else if (calculatedAge < 18) errors.age = 'You must be at least 18 years old';
  if (!fields.sex) errors.sex = 'Select an option';
  if (!fields.fullAddress.trim()) errors.fullAddress = 'Full address is required';
  else if (fields.fullAddress.trim().length < 8) errors.fullAddress = 'Address must be at least 8 characters';
  return errors;
}

export const RegisterView: React.FC<RegisterViewProps> = ({ onRegistered, onCancel }) => {
  const [fields, setFields] = useState({
    name: '', email: '', password: '', employeeId: '', credential: '', birthdate: '', sex: '', fullAddress: '',
  });
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const api = (window as unknown as { adminApi?: AdminApi }).adminApi;
  const calculatedAge = computeAge(fields.birthdate);

  const setField = (key: keyof typeof fields) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFields((current) => ({ ...current, [key]: event.target.value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const handleSubmit = useCallback(async (event: React.FormEvent) => {
    event.preventDefault();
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
        confirmPassword,
        credential: fields.credential.trim(),
        employeeId: fields.employeeId.trim(),
        birthdate: fields.birthdate,
        age: calculatedAge,
        sex: fields.sex as 'male' | 'female' | 'other',
        fullAddress: fields.fullAddress.trim(),
      });
      onRegistered(result.user);
    } catch (error) {
      const { code, message } = getErrorDetails(error);
      const enrollmentCodes = [
        'ENROLLMENT_NOT_FOUND', 'ENROLLMENT_EXPIRED', 'ENROLLMENT_REVOKED',
        'ENROLLMENT_CONSUMED', 'INVALID_ENROLLMENT_CREDENTIAL', 'EMPLOYEE_ID_IN_USE',
        'EMAIL_IN_USE', 'ENROLLMENT_ALREADY_EXISTS',
      ];
      if (code === 'RATE_LIMITED') setServerError('Too many registration attempts. Please wait before trying again.');
      else if (code && enrollmentCodes.includes(code)) setServerError(message || 'Registration failed. Please check your enrollment credential.');
      else setServerError(message || 'Registration failed. Please check your details and try again.');
    } finally {
      setIsLoading(false);
    }
  }, [api, fields, confirmPassword, calculatedAge, onRegistered]);

  return (
    <AdminAuthShell mode="register" onSwitch={onCancel}>
      <div className="admin-auth-heading admin-auth-heading--register">
        <p className="admin-auth-eyebrow">ADMINISTRATOR ENROLLMENT</p>
        <h1 id="admin-auth-title">Create your Admin account.</h1>
        <p>Complete the enrollment details linked to your issued Employee ID and credential.</p>
      </div>

      {serverError && (
        <div className="admin-auth-alert admin-auth-alert--error" role="alert" id="register-server-error">
          <span aria-hidden="true">!</span><p>{serverError}</p>
        </div>
      )}

      <form className="admin-auth-form admin-auth-form--register" onSubmit={handleSubmit} noValidate>
        <section className="admin-auth-section" aria-labelledby="register-account-heading">
          <div className="admin-auth-section__heading">
            <span className="admin-auth-section__index">01</span>
            <div><h2 id="register-account-heading">Account details</h2><p>Name and contact information for your Admin profile.</p></div>
          </div>
          <div className="admin-auth-grid">
            <div className="admin-auth-field admin-auth-field--wide">
              <Label htmlFor="reg-name">Full name<span className="admin-auth-required" aria-hidden="true">*</span></Label>
              <Input id="reg-name" type="text" autoComplete="name" value={fields.name} onChange={setField('name')} disabled={isLoading} aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'reg-name-error' : undefined} />
              {errors.name && <p id="reg-name-error" className="admin-auth-field__error">{errors.name}</p>}
            </div>
            <div className="admin-auth-field admin-auth-field--wide">
              <Label htmlFor="reg-email">Contact email <span className="admin-auth-optional">Optional</span></Label>
              <Input id="reg-email" type="email" autoComplete="email" value={fields.email} onChange={setField('email')} placeholder="you@example.com" disabled={isLoading} aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'reg-email-error' : 'reg-email-hint'} />
              {errors.email
                ? <p id="reg-email-error" className="admin-auth-field__error">{errors.email}</p>
                : <p id="reg-email-hint" className="admin-auth-field__hint">Used for account communication and verification when provided.</p>}
            </div>
          </div>
        </section>

        <section className="admin-auth-section" aria-labelledby="register-access-heading">
          <div className="admin-auth-section__heading">
            <span className="admin-auth-section__index">02</span>
            <div><h2 id="register-access-heading">Enrollment credentials</h2><p>Enter the details supplied by your Admin enrollment contact.</p></div>
          </div>
          <div className="admin-auth-grid">
            <div className="admin-auth-field">
              <Label htmlFor="reg-employee-id">Employee ID<span className="admin-auth-required" aria-hidden="true">*</span></Label>
              <Input id="reg-employee-id" type="text" inputMode="numeric" autoComplete="username" maxLength={6} value={fields.employeeId} onChange={(event) => { setFields((current) => ({ ...current, employeeId: event.target.value.replace(/\D/g, '').slice(0, 6) })); setErrors((current) => ({ ...current, employeeId: undefined })); }} placeholder="6 digits" disabled={isLoading} aria-invalid={Boolean(errors.employeeId)} aria-describedby={errors.employeeId ? 'reg-employee-id-error' : 'reg-employee-id-hint'} />
              {errors.employeeId
                ? <p id="reg-employee-id-error" className="admin-auth-field__error">{errors.employeeId}</p>
                : <p id="reg-employee-id-hint" className="admin-auth-field__hint">Six digits.</p>}
            </div>
            <div className="admin-auth-field">
              <Label htmlFor="reg-credential">Enrollment credential<span className="admin-auth-required" aria-hidden="true">*</span></Label>
              <Input id="reg-credential" type="password" inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={fields.credential} onChange={(event) => { setFields((current) => ({ ...current, credential: event.target.value.replace(/\D/g, '').slice(0, 10) })); setErrors((current) => ({ ...current, credential: undefined })); }} placeholder="10 digits" disabled={isLoading} aria-invalid={Boolean(errors.credential)} aria-describedby={errors.credential ? 'reg-credential-error' : 'reg-credential-hint'} />
              {errors.credential
                ? <p id="reg-credential-error" className="admin-auth-field__error">{errors.credential}</p>
                : <p id="reg-credential-hint" className="admin-auth-field__hint">One-time credential issued by your Admin contact.</p>}
            </div>
          </div>
        </section>

        <section className="admin-auth-section" aria-labelledby="register-security-heading">
          <div className="admin-auth-section__heading">
            <span className="admin-auth-section__index">03</span>
            <div><h2 id="register-security-heading">Password</h2><p>Choose a password of at least 10 characters.</p></div>
          </div>
          <div className="admin-auth-grid">
            <PasswordField id="reg-password" label="Password" value={fields.password} onChange={(event) => { setFields((current) => ({ ...current, password: event.target.value })); setErrors((current) => ({ ...current, password: undefined })); }} autoComplete="new-password" placeholder="At least 10 characters" hint="Minimum 10 characters." error={errors.password} disabled={isLoading} />
            <PasswordField id="reg-confirm-password" label="Confirm password" value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setErrors((current) => ({ ...current, confirmPassword: undefined })); }} autoComplete="new-password" placeholder="Enter the password again" error={errors.confirmPassword} disabled={isLoading} />
          </div>
        </section>

        <section className="admin-auth-section" aria-labelledby="register-profile-heading">
          <div className="admin-auth-section__heading">
            <span className="admin-auth-section__index">04</span>
            <div><h2 id="register-profile-heading">Personal information</h2><p>Required profile fields for Admin enrollment.</p></div>
          </div>
          <div className="admin-auth-grid">
            <div className="admin-auth-field">
              <Label htmlFor="reg-birthdate">Date of birth<span className="admin-auth-required" aria-hidden="true">*</span></Label>
              <Input id="reg-birthdate" type="date" value={fields.birthdate} onChange={setField('birthdate')} disabled={isLoading} aria-invalid={Boolean(errors.birthdate || errors.age)} aria-describedby={errors.birthdate ? 'reg-birthdate-error' : errors.age ? 'reg-age-error' : calculatedAge === null ? undefined : 'reg-age-hint'} />
              {errors.birthdate && <p id="reg-birthdate-error" className="admin-auth-field__error">{errors.birthdate}</p>}
              {!errors.birthdate && errors.age && <p id="reg-age-error" className="admin-auth-field__error">{errors.age}</p>}
              {!errors.birthdate && !errors.age && calculatedAge !== null && <p id="reg-age-hint" className="admin-auth-field__hint">Age: {calculatedAge} years.</p>}
            </div>
            <div className="admin-auth-field">
              <Label htmlFor="reg-sex">Sex<span className="admin-auth-required" aria-hidden="true">*</span></Label>
              <select id="reg-sex" className="tn-ui-input" value={fields.sex} onChange={setField('sex')} disabled={isLoading} aria-invalid={Boolean(errors.sex)} aria-describedby={errors.sex ? 'reg-sex-error' : undefined}>
                <option value="">Select an option</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
              {errors.sex && <p id="reg-sex-error" className="admin-auth-field__error">{errors.sex}</p>}
            </div>
            <div className="admin-auth-field admin-auth-field--wide">
              <Label htmlFor="reg-address">Full address<span className="admin-auth-required" aria-hidden="true">*</span></Label>
              <Input id="reg-address" type="text" autoComplete="street-address" value={fields.fullAddress} onChange={setField('fullAddress')} placeholder="Street, barangay, city, province, ZIP" disabled={isLoading} aria-invalid={Boolean(errors.fullAddress)} aria-describedby={errors.fullAddress ? 'reg-address-error' : undefined} />
              {errors.fullAddress && <p id="reg-address-error" className="admin-auth-field__error">{errors.fullAddress}</p>}
            </div>
          </div>
        </section>

        <div className="admin-auth-actions">
          <Button id="register-cancel-btn" type="button" variant="outline" onClick={onCancel} disabled={isLoading}>Back to sign in</Button>
          <Button id="register-submit-btn" type="submit" className="admin-auth-submit" disabled={isLoading || !api} aria-busy={isLoading}>
            {isLoading ? <><span className="admin-auth-spinner" aria-hidden="true" /> Creating account…</> : <>Register account <span aria-hidden="true">→</span></>}
          </Button>
        </div>
      </form>
    </AdminAuthShell>
  );
};
