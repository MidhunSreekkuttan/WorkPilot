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
        className="fixed inset-0 z-50 bg-background/80 backdrop-blur-md flex items-center justify-center p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-panel dark:bg-surface-container rounded-2xl p-6 border border-outline-variant/50 shadow-level-3 flex flex-col gap-4 w-full max-w-[40vw]"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-headline-sm font-bold text-text-main">
                Invite to Workspace
              </h2>
              <p className="text-body-sm text-text-muted mt-0.5">
                Send an invitation to{" "}
                <strong className="text-text-main">{friend.full_name}</strong> (
                {friend.email}).
              </p>
            </div>
            <button
              type="button"
              aria-label="Close modal"
              onClick={onClose}
              className="text-text-muted hover:text-text-main p-1 rounded-lg cursor-pointer"
            >
              <FaTimes />
            </button>
          </div>

          {serverError && (
            <div className="p-3 rounded-xl bg-error/10 border border-error/30 text-xs text-error font-medium">
              {serverError}
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="flex flex-col gap-4">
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

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-outline-variant/30">
              <GhostBtn
                type="button"
                disabled={isPending}
                onClick={onClose}
                text="Cancel"
                className="px-4 py-2 rounded-lg"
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
                className="px-5 py-2.5 rounded-lg text-xs disabled:opacity-55"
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