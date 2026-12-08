import { memo } from "react";
import {
  FaCheck,
  FaClock,
  FaSpinner,
  FaUserCheck,
  FaUserPlus,
} from "react-icons/fa";
import { SecondaryBtn } from "../../configs/UseBtn";
import { extractApiError } from "../../configs/workspaceHelpers";
import {
  CardSkeletonGrid,
  FriendAvatar,
  SharedWorkspaceBadges,
} from "./FriendSharedUI";

const DiscoverPersonCard = memo(
  ({
    person,
    isOnline,
    isBusy,
    onAccept,
    onDecline,
    onCancel,
    onSendRequest,
  }) => {
    const status = person.relationship_status;
    const reqId = person.request_id;

    return (
      <div className="bg-card/50 dark:bg-surface-container-low rounded-xl p-4 sm:p-5 border border-outline-variant/40 shadow-level-2 flex flex-col justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <FriendAvatar
            src={person.avatar_url}
            name={person.full_name}
            online={isOnline}
          />
          <div className="min-w-0">
            <h3 className="text-title-md font-bold text-text-main truncate">
              {person.full_name}
            </h3>
            <p className="text-xs font-mono text-text-muted truncate">
              @{person.username}
              {person.job_title ? ` • ${person.job_title}` : ""}
            </p>
          </div>
        </div>

        <SharedWorkspaceBadges person={person} />

        <div className="pt-1">
          {status === "friends" ? (
            <span className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/30 text-xs font-semibold">
              <FaUserCheck className="text-xs" />
              Friends
            </span>
          ) : status === "outgoing_pending" ? (
            <div className="flex items-center gap-2">
              <span className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-brand-orange/12 text-brand-orange border border-brand-orange/30 text-xs font-semibold">
                <FaClock className="text-xs" />
                Requested
              </span>
              <button
                type="button"
                disabled={isBusy || !reqId}
                onClick={() => onCancel(reqId)}
                className="py-2 px-3 rounded-lg bg-panel dark:bg-surface-container border border-outline-variant/40 text-xs font-semibold text-error hover:bg-error/10 disabled:opacity-55 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : status === "incoming_pending" ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isBusy || !reqId}
                onClick={() => onAccept(reqId)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/40 hover:bg-brand-emerald/25 text-xs font-semibold disabled:opacity-55 cursor-pointer"
              >
                <FaCheck className="text-xs" />
                Accept
              </button>
              <button
                type="button"
                disabled={isBusy || !reqId}
                onClick={() => onDecline(reqId)}
                className="py-2 px-3 rounded-lg bg-error/15 text-error border border-error/40 hover:bg-error/25 text-xs font-semibold disabled:opacity-55 cursor-pointer"
              >
                Decline
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onSendRequest(person.id)}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-gradient-to-r from-brand-orange to-brand-orange-dark text-white text-xs font-semibold shadow-orange-glow hover:brightness-105 disabled:opacity-55 disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              {isBusy ? (
                <FaSpinner className="animate-spin text-xs" />
              ) : (
                <FaUserPlus className="text-xs" />
              )}
              <span>{isBusy ? "Sending..." : "Add Friend"}</span>
            </button>
          )}
        </div>
      </div>
    );
  }
);

DiscoverPersonCard.displayName = "DiscoverPersonCard";

const DiscoverPeopleTab = memo(
  ({
    debouncedDiscoverQuery,
    isLoading,
    isError,
    error,
    discoverResults,
    onRetry,
    isUserOnline,
    pendingActionIds,
    onAccept,
    onDecline,
    onCancel,
    onSendRequest,
    onOpenAddModal,
  }) => {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2">
          <h2 className="text-title-md font-bold text-text-main">
            {debouncedDiscoverQuery
              ? `Search Results for "${debouncedDiscoverQuery}"`
              : "Workspace Teammates"}
          </h2>
          <span className="text-xs font-mono text-text-muted">
            From your shared workspaces • Prioritized by mutuals
          </span>
        </div>

        {isLoading ? (
          <CardSkeletonGrid count={6} />
        ) : isError ? (
          <div className="py-12 text-center flex flex-col items-center gap-3">
            <p className="text-body-md text-text-muted">
              {extractApiError(error, "Unable to load workspace teammates.")}
            </p>
            <SecondaryBtn
              type="button"
              onClick={onRetry}
              text="Retry"
              className="px-4 py-2 rounded-lg text-xs"
            />
          </div>
        ) : discoverResults.length === 0 ? (
          <div className="py-14 px-6 text-center rounded-2xl border border-dashed border-outline-variant/50 bg-card/30 dark:bg-surface-container-low flex flex-col items-center gap-2.5">
            <FaUserPlus className="text-2xl text-text-muted mb-1" />
            <p className="text-title-md font-bold text-text-main">
              {debouncedDiscoverQuery
                ? "No matching workspace teammates found"
                : "No workspace teammates to add right now"}
            </p>
            <p className="text-body-sm text-text-muted max-w-md">
              {debouncedDiscoverQuery
                ? "Try a different name, username, or email, or use Add Friend above to connect with people outside your workspaces."
                : "Teammates from your shared workspaces who aren't friends yet will appear here. Use the Add Friend button to connect with people outside your workspaces by email or username."}
            </p>
            {!debouncedDiscoverQuery && onOpenAddModal && (
              <SecondaryBtn
                type="button"
                onClick={onOpenAddModal}
                text="Add Friend"
                className="mt-1 px-4 py-2 rounded-lg text-xs"
              />
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {discoverResults.map((person) => {
              const reqId = person.request_id;
              const isBusy =
                pendingActionIds.has(String(person.id)) ||
                Boolean(reqId && pendingActionIds.has(String(reqId)));

              return (
                <DiscoverPersonCard
                  key={person.id}
                  person={person}
                  isOnline={isUserOnline(person.id)}
                  isBusy={isBusy}
                  onAccept={onAccept}
                  onDecline={onDecline}
                  onCancel={onCancel}
                  onSendRequest={onSendRequest}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  }
);

DiscoverPeopleTab.displayName = "DiscoverPeopleTab";

export default DiscoverPeopleTab;

