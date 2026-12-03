"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card } from "@/components/ui";
import { ChangePasswordForm } from "@/components/profile/ChangePasswordForm";
import { AvatarUploader } from "@/components/profile/AvatarUploader";
import { updateOwnCustomerProfile, changeOwnCustomerPassword, uploadOwnCustomerAvatar } from "@/lib/api/portal";

/**
 * Customer self-service account page: edit name/phone/company, upload an
 * avatar, and change password. `plan` and `email` stay read-only here —
 * plan is billing-controlled, email has its own (more sensitive) flow —
 * matching PATCH /api/portal/customers/me's allowed-field allowlist.
 */
export function PortalProfile({ customer: initialCustomer }) {
  const router = useRouter();
  const [customer, setCustomer] = useState(initialCustomer);
  const [name, setName] = useState(initialCustomer?.name ?? "");
  const [phone, setPhone] = useState(initialCustomer?.phone ?? "");
  const [company, setCompany] = useState(initialCustomer?.company ?? "");
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleProfileSubmit(event) {
    event.preventDefault();
    setFormError("");
    setSuccess(false);
    if (!name.trim()) {
      setFieldErrors({ name: "Name is required." });
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const { customer: updated } = await updateOwnCustomerProfile({
        name: name.trim(),
        phone: phone.trim(),
        company: company.trim(),
      });
      setCustomer(updated);
      setSuccess(true);
      router.refresh();
    } catch (err) {
      if (err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      } else {
        setFormError(err.message || "Unable to update your profile.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleAvatarUploaded({ customer: updated }) {
    setCustomer(updated);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-headline-md text-text-primary">Profile</h1>

      <Card>
        <h2 className="mb-3 text-label-sm font-medium text-text-secondary">Photo</h2>
        <AvatarUploader
          name={customer?.name}
          src={customer?.avatarUrl}
          uploadFn={uploadOwnCustomerAvatar}
          onUploaded={handleAvatarUploaded}
        />
      </Card>

      <Card>
        <h2 className="mb-3 text-label-sm font-medium text-text-secondary">Contact details</h2>
        <form onSubmit={handleProfileSubmit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="portal-profile-name" className="text-label-sm font-medium text-text-secondary">
              Full name
            </label>
            <input
              id="portal-profile-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={Boolean(fieldErrors.name)}
              className="h-9 rounded-lg border border-border-subtle bg-canvas-bg px-space-sm text-body-sm text-text-primary focus:border-primary focus:bg-surface-card"
            />
            {fieldErrors.name ? (
              <p role="alert" className="text-label-sm text-sla-critical-text">
                {fieldErrors.name}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="portal-profile-phone" className="text-label-sm font-medium text-text-secondary">
              Phone <span className="text-text-tertiary">(optional)</span>
            </label>
            <input
              id="portal-profile-phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className="h-9 rounded-lg border border-border-subtle bg-canvas-bg px-space-sm text-body-sm text-text-primary focus:border-primary focus:bg-surface-card"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="portal-profile-company" className="text-label-sm font-medium text-text-secondary">
              Company <span className="text-text-tertiary">(optional)</span>
            </label>
            <input
              id="portal-profile-company"
              value={company}
              onChange={(event) => setCompany(event.target.value)}
              className="h-9 rounded-lg border border-border-subtle bg-canvas-bg px-space-sm text-body-sm text-text-primary focus:border-primary focus:bg-surface-card"
            />
          </div>

          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-body-sm">
            <dt className="text-text-tertiary">Email</dt>
            <dd className="text-text-primary">{customer?.email}</dd>
            <dt className="text-text-tertiary">Plan</dt>
            <dd className="text-text-primary">{customer?.plan}</dd>
          </dl>
          <p className="text-label-sm text-text-tertiary">
            To change your plan or email, please open a ticket with our support team.
          </p>

          {formError ? (
            <p role="alert" className="text-label-sm text-sla-critical-text">
              {formError}
            </p>
          ) : null}
          {success ? <p className="text-label-sm text-sla-good-text">Profile updated.</p> : null}

          <Button type="submit" disabled={submitting || !name.trim()} className="self-start">
            {submitting ? "Saving..." : "Save changes"}
          </Button>
        </form>
      </Card>

      <ChangePasswordForm onSubmit={changeOwnCustomerPassword} />
    </div>
  );
}
