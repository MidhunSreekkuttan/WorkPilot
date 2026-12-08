import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { FaBell, FaEnvelope, FaSpinner, FaUndo } from "react-icons/fa";
import {
  fetchNotificationPreferences,
  updateNotificationPreferences,
} from "../../configs/notificationApi";
import { SecondaryBtn } from "../../configs/UseBtn";
import { extractApiError } from "../../configs/workspaceHelpers";
import { useGlobalUserContext } from "../../context/GlobalUserContext";
import { useFetchApi, useMutateApi } from "../../coustom-hooks/UseCallApi";

const DEFAULT_PREFERENCES = {
  in_app_enabled: true,
  email_enabled: true,
  task_notifications: true,
  deadline_reminders: true,
  workspace_notifications: true,
  project_notifications: true,
  social_notifications: true,
  low_priority_notifications: true,
};

const DELIVERY_CHANNELS = [
  {
    key: "in_app_enabled",
    title: "In-App Notifications",
    desc: "Receive real-time updates in the WorkPilot notification bell.",
    badge: "IN-APP",
  },
  {
    key: "email_enabled",
    title: "Email Alerts",
    desc: "Send emails for high-priority events like invites, role changes, and overdue tasks.",
    badge: "EMAIL",
  },
];

const CATEGORY_TOGGLES = [
  {
    key: "task_notifications",
    title: "Tasks & Reviews",
    desc: "Task assignments, status updates, review requests, revisions, comments, and mentions.",
    badge: "TASKS",
  },
  {
    key: "deadline_reminders",
    title: "Deadline & Overdue Reminders",
    desc: "24-hour approaching due date alerts and overdue escalation notices.",
    badge: "HIGH PRIORITY",
  },
  {
    key: "workspace_notifications",
    title: "Workspaces & Membership",
    desc: "Workspace invitations, role promotions/demotions, removal, and deletion notices.",
    badge: "WORKSPACES",
  },
  {
    key: "project_notifications",
    title: "Projects & Milestones",
    desc: "Being added to project squads and project status updates.",
    badge: "PROJECTS",
  },
  {
    key: "social_notifications",
    title: "Social & Friends",
    desc: "Friend requests received and connection acceptance updates.",
    badge: "SOCIAL",
  },
  {
    key: "low_priority_notifications",
    title: "Low-Priority Updates",
    desc: "Workspace file uploads and other non-urgent activity alerts.",
    badge: "LOW PRIORITY",
  },
];

const ToggleSwitch = ({ id, checked, disabled, label, onToggle }) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={onToggle}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
      checked
        ? "bg-brand-orange border-brand-orange"
        : "bg-surface-container-highest dark:bg-card border-outline-variant/60"
    }`}
  >
    <span
      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
        checked ? "translate-x-6" : "translate-x-1"
      }`}
    />
  </button>
);

const NotificationSettings = () => {
  const queryClient = useQueryClient();
  const { isAuthenticated } = useGlobalUserContext();

  const {
    data: prefsData,
    isLoading,
    isError,
    error,
    refetch,
  } = useFetchApi(["notification-preferences"], "/notifications/preferences/", {
    enabled: Boolean(isAuthenticated),
    queryFn: fetchNotificationPreferences,
  });

  const preferences = {
    ...DEFAULT_PREFERENCES,
    ...(prefsData || {}),
  };

  const updateMutation = useMutateApi(
    (payload) => updateNotificationPreferences(payload),
    {
      invalidateKeys: [["notification-preferences"]],
      onMutate: async (payload) => {
        await queryClient.cancelQueries({
          queryKey: ["notification-preferences"],
        });
        const previous = queryClient.getQueryData(["notification-preferences"]);
        queryClient.setQueryData(["notification-preferences"], (oldData) => ({
          ...DEFAULT_PREFERENCES,
          ...(oldData || {}),
          ...payload,
        }));
        return { previous };
      },
      onError: (err, _payload, context) => {
        if (context?.previous !== undefined) {
          queryClient.setQueryData(
            ["notification-preferences"],
            context.previous
          );
        }
        toast.error(
          extractApiError(err, "Unable to update notification preferences.")
        );
      },
      onSuccess: (updatedData, payload) => {
        queryClient.setQueryData(["notification-preferences"], updatedData);
        if (Object.keys(payload).length > 1) {
          toast.success("Notification preferences reset to defaults.");
        }
      },
    }
  );

  const handleToggle = (key) => {
    const nextValue = !preferences[key];
    updateMutation.mutate({ [key]: nextValue });
  };

  const isAlreadyDefaults = Object.entries(DEFAULT_PREFERENCES).every(
    ([key, val]) => Boolean(preferences[key]) === val
  );

  const handleResetDefaults = () => {
    if (isAlreadyDefaults || updateMutation.isPending) return;
    updateMutation.mutate({ ...DEFAULT_PREFERENCES });
  };

  if (isLoading) {
    return (
      <div className="flex flex-col gap-5">
        <div className="border-b border-outline-variant/30 pb-4 flex items-center justify-between">
          <div className="space-y-2 animate-pulse">
            <div className="h-5 w-52 rounded bg-card dark:bg-surface-container-highest" />
            <div className="h-3.5 w-72 rounded bg-card/80 dark:bg-surface-container-highest/70" />
          </div>
          <div className="h-9 w-36 rounded-lg bg-card dark:bg-surface-container-highest animate-pulse" />
        </div>
        {[1, 2, 3, 4, 5, 6].map((slot) => (
          <div
            key={slot}
            className="h-20 rounded-xl bg-card/60 dark:bg-surface-container-low border border-outline-variant/30 animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="py-10 text-center flex flex-col items-center gap-3">
        <p className="text-body-md text-text-muted max-w-md">
          {extractApiError(
            error,
            "Unable to load your notification preferences."
          )}
        </p>
        <SecondaryBtn
          type="button"
          onClick={() => refetch()}
          text="Try Again"
          className="px-4 py-2 rounded-lg text-xs"
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-outline-variant/30 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-headline-sm text-text-main font-bold">
            Notification Preferences
          </h2>
          <p className="text-body-sm text-text-muted mt-0.5">
            Control which WorkPilot alerts appear in your bell feed and inbox.
          </p>
        </div>

        <SecondaryBtn
          type="button"
          disabled={isAlreadyDefaults || updateMutation.isPending}
          onClick={handleResetDefaults}
          text={updateMutation.isPending ? "Saving..." : "Reset to defaults"}
          icon={
            updateMutation.isPending ? (
              <FaSpinner className="text-xs animate-spin" />
            ) : (
              <FaUndo className="text-xs" />
            )
          }
          position="left"
          className="text-xs px-3.5 py-2 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
        />
      </div>

      {/* Delivery Channels */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-label-caps text-text-muted font-mono">
          <FaEnvelope className="text-brand-orange text-xs" />
          <span>Delivery Channels</span>
        </div>

        <div className="flex flex-col gap-3">
          {DELIVERY_CHANNELS.map((item) => {
            const isChecked = Boolean(preferences[item.key]);
            return (
              <div
                key={item.key}
                className="flex items-start sm:items-center justify-between gap-3 sm:gap-4 p-3.5 sm:p-4 rounded-xl bg-card/50 dark:bg-surface-container-low border border-outline-variant/40"
              >
                <label htmlFor={`pref-${item.key}`} className="flex-1 min-w-0 cursor-pointer">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-title-md font-bold text-text-main">
                      {item.title}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[10px] font-mono font-semibold">
                      {item.badge}
                    </span>
                  </div>
                  <p className="text-body-sm text-text-muted mt-0.5">
                    {item.desc}
                  </p>
                </label>

                <ToggleSwitch
                  id={`pref-${item.key}`}
                  checked={isChecked}
                  disabled={false}
                  label={item.title}
                  onToggle={() => handleToggle(item.key)}
                />
              </div>
            );
          })}
        </div>
      </section>

      {/* Categories & Activity */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-label-caps text-text-muted font-mono">
          <FaBell className="text-brand-cyan text-xs" />
          <span>Categories &amp; Activity</span>
        </div>

        <div className="flex flex-col gap-3">
          {CATEGORY_TOGGLES.map((item) => {
            const isChecked = Boolean(preferences[item.key]);
            return (
              <div
                key={item.key}
                className="flex items-start sm:items-center justify-between gap-3 sm:gap-4 p-3.5 sm:p-4 rounded-xl bg-card/50 dark:bg-surface-container-low border border-outline-variant/40"
              >
                <label htmlFor={`pref-${item.key}`} className="flex-1 min-w-0 cursor-pointer">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-title-md font-bold text-text-main">
                      {item.title}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-surface-container-highest text-text-muted border border-outline-variant/30 text-[10px] font-mono font-semibold">
                      {item.badge}
                    </span>
                  </div>
                  <p className="text-body-sm text-text-muted mt-0.5">
                    {item.desc}
                  </p>
                </label>

                <ToggleSwitch
                  id={`pref-${item.key}`}
                  checked={isChecked}
                  disabled={false}
                  label={item.title}
                  onToggle={() => handleToggle(item.key)}
                />
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export default NotificationSettings;