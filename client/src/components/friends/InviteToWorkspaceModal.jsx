import { memo, useState } from "react";
import { FaPaperPlane, FaSpinner, FaTimes } from "react-icons/fa";
import { GhostBtn, PrimaryBtn } from "../../configs/UseBtn";

const InviteToWorkspaceModal = memo(
  ({
    friend,
    managedWorkspaces,
    isPending,
    serverError,
    onClose,
    onSubmit,
    onClearError,
  }) => {
    const [selectedWorkspaceId, setSelectedWorkspaceId] = useState(() => {
      if (!Array.isArray(managedWorkspaces) || managedWorkspaces.length === 0) {
        return "";
      }
      return String(managedWorkspaces[0].id);
    });
    const [inviteRole, setInviteRole] = useState("member");

    if (!friend) return null;

    const handleFormSubmit = (e) => {
      e.preventDefault();
      if (!selectedWorkspaceId || managedWorkspaces.length === 0 || isPending) {
        return;
      }
      onSubmit({
        friend,
        workspaceId: selectedWorkspaceId,
        role: inviteRole,
      });
    };

    return (
      <div
        onClick={() => {
          if (!isPending) onClose();
        }}
        className="fixed inset-0 z-50 bg-background/80 backdrop-blur-md flex items-end sm:items-center justify-center p-2.5 sm:p-6"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/50 shadow-level-3 flex flex-col w-full max-w-md max-h-[90dvh] overflow-hidden"
        >
          <div className="shrink-0 flex items-start justify-between gap-3 p-5 sm:p-6 border-b border-outline-variant/30">
            <div>
              <h2 className="text-headline-sm font-bold text-text-main">
                Invite to Workspace
              </h2>
              <p className="text-body-sm text-text-muted mt-0.5 break-words">
                Send an invitation to{" "}
                <strong className="text-text-main">{friend.full_name}</strong> (
                {friend.email}).
              </p>
            </div>
            <button
              type="button"
              aria-label="Close modal"
              onClick={onClose}
              className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer shrink-0"
            >
              <FaTimes />
            </button>
          </div>

          <form onSubmit={handleFormSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-4">
              {serverError && (
                <div className="p-3 rounded-xl bg-error/10 border border-error/30 text-xs text-error font-medium">
                  {serverError}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="inviteWorkspaceSelect"
                  className="text-label-md text-text-main font-semibold"
                >
                  Managed Workspace
                </label>
                {managedWorkspaces.length > 0 ? (
                  <select
                    id="inviteWorkspaceSelect"
                    value={selectedWorkspaceId}
                    onChange={(e) => {
                      setSelectedWorkspaceId(e.target.value);
                      onClearError();
                    }}
                    className="input-kinetic cursor-pointer"
                  >
                    {managedWorkspaces.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {ws.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="rounded-lg border border-outline-variant/40 bg-surface-container/60 px-3 py-2.5 text-xs text-text-muted">
                    This friend already belongs to or has a pending invitation for
                    all of your managed workspaces.
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="inviteRoleSelect"
                  className="text-label-md text-text-main font-semibold"
                >
                  Workspace Role
                </label>
                <select
                  id="inviteRoleSelect"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="input-kinetic cursor-pointer"
                >
                  <option value="member">Member</option>
                  <option value="manager">Manager</option>
                </select>
              </div>
            </div>

            <div className="shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 px-5 sm:px-6 py-4 border-t border-outline-variant/30 bg-panel/95 dark:bg-surface-container">
              <GhostBtn
                type="button"
                disabled={isPending}
                onClick={onClose}
                text="Cancel"
                className="px-4 py-2.5 sm:py-2 rounded-lg justify-center"
              />
              <PrimaryBtn
                type="submit"
                disabled={
                  isPending ||
                  !selectedWorkspaceId ||
                  managedWorkspaces.length === 0
                }
                text={isPending ? "Inviting..." : "Send Invite"}
                icon={
                  isPending ? (
                    <FaSpinner className="animate-spin text-xs" />
                  ) : (
                    <FaPaperPlane className="text-xs" />
                  )
                }
                position="left"
                className="px-5 py-2.5 rounded-lg text-xs justify-center disabled:opacity-55"
              />
            </div>
          </form>
        </div>
      </div>
    );
  }
);

InviteToWorkspaceModal.displayName = "InviteToWorkspaceModal";

export default InviteToWorkspaceModal;