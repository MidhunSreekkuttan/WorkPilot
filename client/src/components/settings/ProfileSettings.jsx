import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  FaCheck,
  FaEnvelope,
  FaGoogle,
  FaIdBadge,
  FaKey,
  FaLock,
  FaSpinner,
  FaTrash,
  FaUpload,
  FaUser,
} from "react-icons/fa";
import AxiosInstance, { resolveBackendUrl } from "../../configs/AxiosInstance";
import { getInitials } from "../../configs/taskHelpers";
import { extractApiError } from "../../configs/workspaceHelpers";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../../configs/UseBtn";
import { useGlobalUserContext } from "../../context/GlobalUserContext";
import { useFetchApi, useMutateApi } from "../../coustom-hooks/UseCallApi";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const PROFILE_DEPENDENCY_KEYS = [
  ["dashboard"],
  ["workspace-dashboard"],
  ["workspace"],
  ["workspace-overview"],
  ["workspace-members"],
  ["workspace-projects"],
  ["project-details"],
  ["workspace-tasks"],
  ["my-tasks"],
  ["workspace-files"],
  ["task-comments"],
  ["friends"],
  ["friend-requests"],
  ["friends-discover"],
  ["chats"],
  ["notifications-feed"],
];

const extractFieldErrors = (error) => {
  const data = error?.response?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const mapped = {};
  for (const [key, val] of Object.entries(data)) {
    if (Array.isArray(val) && val[0]) {
      mapped[key] = String(val[0]);
    } else if (typeof val === "string") {
      mapped[key] = val;
    }
  }
  return mapped;
};

const ProfileSettings = () => {
  const queryClient = useQueryClient();
  const fileInputRef = useRef(null);
  const { userData, setUserData } = useGlobalUserContext();

  const [draft, setDraft] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [failedAvatarUrl, setFailedAvatarUrl] = useState("");

  const { data: profileResponse, isLoading: isProfileLoading } = useFetchApi(
    ["user-profile"],
    "/auth/profile/",
    {
      enabled: Boolean(userData),
    }
  );

  const profile = profileResponse?.data || userData || {};
  const serverValues = {
    first_name: profile.first_name || "",
    last_name: profile.last_name || "",
    email: profile.email || "",
    job_title: profile.job_title || "",
  };

  const formValues = draft ?? serverValues;
  const isDirty =
    draft !== null &&
    (draft.first_name !== serverValues.first_name ||
      draft.last_name !== serverValues.last_name ||
      draft.email !== serverValues.email ||
      draft.job_title !== serverValues.job_title);

  const syncUserCaches = (updatedUser) => {
    setUserData(updatedUser);
    queryClient.setQueryData(["user-profile"], { data: updatedUser });
  };

  const updateProfileMutation = useMutateApi(
    (payload) => AxiosInstance.patch("/auth/profile/", payload),
    {
      invalidateKeys: PROFILE_DEPENDENCY_KEYS,
      onSuccess: (response) => {
        syncUserCaches(response.data);
        setDraft(null);
        setFieldErrors({});
        toast.success("Profile updated.");
      },
      onError: (error) => {
        const errors = extractFieldErrors(error);
        setFieldErrors(errors);
        toast.error(extractApiError(error, "Unable to save profile changes."));
      },
    }
  );

  const uploadAvatarMutation = useMutateApi(
    (formData) => AxiosInstance.post("/auth/profile/avatar/", formData),
    {
      invalidateKeys: PROFILE_DEPENDENCY_KEYS,
      onSuccess: (response) => {
        syncUserCaches(response.data);
        setFailedAvatarUrl("");
        toast.success("Profile avatar updated.");
      },
      onError: (error) => {
        toast.error(extractApiError(error, "Unable to upload avatar image."));
      },
    }
  );

  const removeAvatarMutation = useMutateApi(
    () => AxiosInstance.delete("/auth/profile/avatar/"),
    {
      invalidateKeys: PROFILE_DEPENDENCY_KEYS,
      onSuccess: (response) => {
        syncUserCaches(response.data);
        setFailedAvatarUrl("");
        toast.info("Profile avatar removed.");
      },
      onError: (error) => {
        toast.error(extractApiError(error, "Unable to remove avatar."));
      },
    }
  );

  const isAvatarBusy =
    uploadAvatarMutation.isPending || removeAvatarMutation.isPending;

  const handleFieldChange = (e) => {
    const { name, value } = e.target;
    setDraft((prev) => ({
      ...(prev ?? serverValues),
      [name]: value,
    }));
    if (fieldErrors[name] || fieldErrors.detail) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        delete next.detail;
        return next;
      });
    }
  };

  const handleDiscard = () => {
    setDraft(null);
    setFieldErrors({});
  };

  const handleAvatarSelected = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || isAvatarBusy) return;

    if (!ALLOWED_IMAGE_TYPES.has((file.type || "").toLowerCase())) {
      toast.error("Please choose a PNG, JPG, WEBP, or GIF image.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      toast.error("Avatar image must be 5 MB or smaller.");
      return;
    }

    const formData = new FormData();
    formData.append("avatar", file);
    uploadAvatarMutation.mutate(formData);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (updateProfileMutation.isPending) return;

    const trimmedFirst = formValues.first_name.trim();
    const trimmedEmail = formValues.email.trim().toLowerCase();
    const clientErrors = {};

    if (!trimmedFirst) {
      clientErrors.first_name = "First name is required.";
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      clientErrors.email = "Enter a valid work email address.";
    }

    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    updateProfileMutation.mutate({
      first_name: trimmedFirst,
      last_name: formValues.last_name.trim(),
      email: trimmedEmail,
      job_title: formValues.job_title.trim(),
    });
  };

  const displayName =
    [formValues.first_name, formValues.last_name].filter(Boolean).join(" ").trim() ||
    profile.full_name ||
    formValues.email ||
    "User";
  const avatarSrc = resolveBackendUrl(profile.avatar_url);
  const showAvatarImage =
    Boolean(avatarSrc) && failedAvatarUrl !== avatarSrc;

  if (isProfileLoading && !profile.email) {
    return (
      <div className="flex flex-col gap-5 animate-pulse">
        <div className="h-6 w-48 rounded bg-card dark:bg-surface-container-highest" />
        <div className="h-24 rounded-xl bg-card dark:bg-surface-container-highest" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((slot) => (
            <div
              key={slot}
              className="h-12 rounded-lg bg-card dark:bg-surface-container-highest"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <div className="border-b border-outline-variant/30 pb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-headline-sm text-text-main font-bold">
            Profile &amp; Identity
          </h2>
          <p className="text-body-sm text-text-muted mt-0.5">
            Manage your display name, role title, email, and workspace avatar.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border ${profile.has_usable_password === false
            ? "bg-brand-cyan/15 text-brand-cyan border-brand-cyan/30"
            : "bg-brand-emerald/15 text-brand-emerald border-brand-emerald/30"
            }`}
        >
          {profile.has_usable_password === false ? (
            <>
              <FaGoogle className="text-[10px]" />
              Google Account
            </>
          ) : (
            <>
              <FaKey className="text-[10px]" />
              Email &amp; Password
            </>
          )}
        </span>
      </div>

      {/* Avatar Banner */}
      <div className="p-4 sm:p-5 rounded-xl bg-card/60 dark:bg-surface-container-low border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative shrink-0">
            {showAvatarImage ? (
              <img
                src={avatarSrc}
                alt={displayName}
                onError={() => setFailedAvatarUrl(avatarSrc)}
                className="w-16 h-16 rounded-full object-cover ring-2 ring-brand-orange"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-brand-orange/15 text-brand-orange border-2 border-brand-orange/40 font-mono font-bold text-lg flex items-center justify-center">
                {getInitials(displayName)}
              </div>
            )}
            <span className="absolute bottom-0 right-0 w-4 h-4 rounded-full bg-brand-emerald border-2 border-panel" />
          </div>

          <div className="min-w-0">
            <h3 className="text-title-md font-bold text-text-main truncate">
              {displayName}
            </h3>
            <p className="text-body-sm text-text-muted truncate">
              {formValues.job_title || "No role title set"}
              {formValues.email ? ` • ${formValues.email}` : ""}
            </p>
            <p className="text-[11px] font-mono text-text-placeholder mt-0.5">
              PNG, JPG, WEBP or GIF up to 5 MB
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleAvatarSelected}
            className="hidden"
          />
          <SecondaryBtn
            type="button"
            disabled={isAvatarBusy}
            onClick={() => fileInputRef.current?.click()}
            text={uploadAvatarMutation.isPending ? "Uploading..." : "Upload Avatar"}
            icon={
              uploadAvatarMutation.isPending ? (
                <FaSpinner className="text-xs animate-spin" />
              ) : (
                <FaUpload className="text-xs" />
              )
            }
            position="left"
            className="text-xs px-3.5 py-2 min-h-[40px] disabled:opacity-60 disabled:cursor-not-allowed"
          />
          <GhostBtn
            type="button"
            disabled={!profile.avatar_url || isAvatarBusy}
            onClick={() => removeAvatarMutation.mutate()}
            text={removeAvatarMutation.isPending ? "Removing..." : "Remove"}
            icon={<FaTrash className="text-xs" />}
            position="left"
            className="text-xs px-3 py-2 min-h-[40px] text-error hover:text-error disabled:opacity-45 disabled:cursor-not-allowed"
          />
        </div>
      </div>

      {fieldErrors.detail && (
        <div className="p-3 rounded-xl bg-error/10 border border-error/30 text-xs text-error font-medium">
          {fieldErrors.detail}
        </div>
      )}

      {/* Profile Fields Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="first_name"
            className="text-label-md text-text-main font-semibold"
          >
            First Name <span className="text-brand-orange">*</span>
          </label>
          <div className="relative">
            <FaUser className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-xs" />
            <input
              id="first_name"
              type="text"
              name="first_name"
              required
              maxLength={150}
              value={formValues.first_name}
              onChange={handleFieldChange}
              placeholder="Alex"
              className="input-kinetic pl-9"
            />
          </div>
          {fieldErrors.first_name && (
            <p className="text-xs text-error">{fieldErrors.first_name}</p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="last_name"
            className="text-label-md text-text-main font-semibold"
          >
            Last Name
          </label>
          <input
            id="last_name"
            type="text"
            name="last_name"
            maxLength={150}
            value={formValues.last_name}
            onChange={handleFieldChange}
            placeholder="Chen"
            className="input-kinetic"
          />
          {fieldErrors.last_name && (
            <p className="text-xs text-error">{fieldErrors.last_name}</p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="email"
            className="text-label-md text-text-main font-semibold"
          >
            Work Email <span className="text-brand-orange">*</span>
          </label>
          <div className="relative">
            <FaEnvelope className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-xs" />
            <div className="flex items-center justify-between gap-2 input-kinetic pl-9 cursor-default opacity-50">
              <span className="truncate min-w-0">{formValues.email}</span>
              <FaLock className="shrink-0" />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="job_title"
            className="text-label-md text-text-main font-semibold"
          >
            Role / Job Title
          </label>
          <div className="relative">
            <FaIdBadge className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-xs" />
            <input
              id="job_title"
              type="text"
              name="job_title"
              maxLength={200}
              value={formValues.job_title}
              onChange={handleFieldChange}
              placeholder="Engineering Manager"
              className="input-kinetic pl-9"
            />
          </div>
          {fieldErrors.job_title && (
            <p className="text-xs text-error">{fieldErrors.job_title}</p>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="pt-4 mt-2 border-t border-outline-variant/30 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 sm:gap-3">
        <GhostBtn
          type="button"
          disabled={!isDirty || updateProfileMutation.isPending}
          onClick={handleDiscard}
          text="Discard Changes"
          className="w-full sm:w-auto px-4 py-2.5 justify-center disabled:opacity-45 disabled:cursor-not-allowed"
        />
        <PrimaryBtn
          type="submit"
          disabled={!isDirty || updateProfileMutation.isPending}
          text={updateProfileMutation.isPending ? "Saving..." : "Save Profile"}
          icon={
            updateProfileMutation.isPending ? (
              <FaSpinner className="text-xs animate-spin" />
            ) : (
              <FaCheck className="text-xs" />
            )
          }
          position="left"
          className="w-full sm:w-auto px-6 py-2.5 rounded-lg text-label-lg justify-center disabled:opacity-55 disabled:cursor-not-allowed"
        />
      </div>
    </form>
  );
};

export default ProfileSettings;