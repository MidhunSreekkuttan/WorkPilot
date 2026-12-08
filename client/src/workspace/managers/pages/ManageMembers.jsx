import { useCallback, useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  FaCheck,
  FaClock,
  FaCopy,
  FaEnvelope,
  FaExclamationTriangle,
  FaSearch,
  FaShieldAlt,
  FaSpinner,
  FaTimes,
  FaTrashAlt,
  FaUserPlus,
  FaUsers,
} from "react-icons/fa";
import AxiosInstance, { resolveBackendUrl } from "../../../configs/AxiosInstance";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import WorkspaceSkeleton from "../../shared/components/WorkspaceLoaders";
import { useGlobalUserContext } from "../../../context/GlobalUserContext";
import { useSocket } from "../../../context/SocketContext";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import useForm from "../../../coustom-hooks/UseForm";

const getInitials = (name) => {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
};

const formatRelativeTime = (dateValue) => {
  if (!dateValue) return "No activity";
  const timestamp = new Date(dateValue).getTime();
  if (Number.isNaN(timestamp)) return "No activity";

  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  return `${days}d ago`;
};

const extractApiError = (error, fallback) => {
  const data = error?.response?.data;
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (typeof data.message === "string") return data.message;
  if (Array.isArray(data) && data[0]) return String(data[0]);
  const firstKey = Object.keys(data)[0];
  if (firstKey) {
    const val = data[firstKey];
    if (Array.isArray(val) && val[0]) return String(val[0]);
    if (typeof val === "string") return val;
  }
  return fallback;
};

const MemberAvatar = ({ src, name }) => {
  const [failedSrc, setFailedSrc] = useState("");
  const resolvedSrc = resolveBackendUrl(src);

  if (resolvedSrc && failedSrc !== resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt={name || "Teammate"}
        onError={() => setFailedSrc(resolvedSrc)}
        className="w-10 h-10 rounded-full object-cover ring-2 ring-outline-variant/30"
      />
    );
  }

  return (
    <div className="w-10 h-10 rounded-full bg-brand-orange/15 text-brand-orange border border-brand-orange/30 font-mono font-bold text-xs flex items-center justify-center ring-2 ring-outline-variant/30">
      {getInitials(name)}
    </div>
  );
};

const ManageMembers = () => {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { userData } = useGlobalUserContext();
  const { isUserOnline } = useSocket();
  const outletContext = useOutletContext() || {};
  const workspaceName =
    outletContext.workspace?.name || `Workspace #${workspaceId}`;

  const [roleFilter, setRoleFilter] = useState("all"); // "all" | "manager" | "member"
  const [searchQueryParams, setSearchQueryParams] = useSearchParams()
  const [searchQuery, setSearchQuery] = useState(() => searchQueryParams.get("search-project") || "");
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [generatedTokenInfo, setGeneratedTokenInfo] = useState(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState(null);
  const [pendingMemberIds, setPendingMemberIds] = useState(() => new Set());
  const [pendingInviteIds, setPendingInviteIds] = useState(() => new Set());

  const handleSearchQuery = useCallback((searchQuery) => {
    setSearchQuery(searchQuery?.trim())
    setSearchQueryParams((prev) => {
      if (searchQuery) {
        prev.set("search-members", searchQuery)
      } else {
        prev.delete("search-members")
      }
      return prev
    })
  }, [setSearchQueryParams])

  const inviteInputRef = useRef(null);

  const { values, handleChange } = useForm({
    inviteEmail: "",
    inviteRole: "member",
  });

  const {
    data: membersResponse,
    isLoading,
    isError,
    error,
    refetch,
  } = useFetchApi(
    ["workspace-members", workspaceId],
    `/workspaces/${workspaceId}/members/`,
    {
      enabled: Boolean(workspaceId),
    }
  );

  const { data: invitationsResponse } = useFetchApi(
    ["workspace-invitations", workspaceId],
    `/workspaces/${workspaceId}/invitations/`,
    {
      enabled: Boolean(workspaceId),
    }
  );

  useEffect(() => {
    if (isInviteModalOpen || memberToRemove) {
      document.body.style.overflow = "hidden";
      if (isInviteModalOpen && !generatedTokenInfo) {
        inviteInputRef.current?.focus();
      }
    } else {
      document.body.style.overflow = "";
    }

    const handleEsc = (e) => {
      if (e.key === "Escape") {
        setIsInviteModalOpen(false);
        setGeneratedTokenInfo(null);
        setMemberToRemove(null);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isInviteModalOpen, generatedTokenInfo, memberToRemove]);

  const memberInvalidationKeys = [
    ["workspace-members", workspaceId],
    ["workspace-overview", workspaceId],
    ["workspace-detail", workspaceId],
    ["workspace-projects", workspaceId],
    ["workspace-tasks", workspaceId],
    ["my-tasks", workspaceId],
    ["workspace-files", workspaceId],
    ["workspace-invitations", workspaceId],
    ["project-details", workspaceId],
    ["project-tasks", workspaceId],
    ["workspace"],
    ["workspace-dashboard"],
    ["dashboard"],
    ["friends"],
    ["friends-discover"],
    ["chats"],
    ["notifications-unread-count"],
    ["notifications-feed"],
  ];

  const invalidateWorkspaceMemberQueries = () => {
    memberInvalidationKeys.forEach((queryKey) => {
      queryClient.invalidateQueries({ queryKey, refetchType: "all" });
    });
  };

  const toggleRoleMutation = useMutateApi(
    ({ memberId, nextRole }) =>
      AxiosInstance.patch(
        `/workspaces/${workspaceId}/members/${memberId}/`,
        { role: nextRole }
      ),
    {
      invalidateKeys: memberInvalidationKeys,
      onMutate: async ({ memberId, nextRole }) => {
        const queryKey = ["workspace-members", workspaceId];
        await queryClient.cancelQueries({ queryKey });
        const previousMembers = queryClient.getQueryData(queryKey);

        queryClient.setQueryData(queryKey, (oldResponse) => {
          if (!oldResponse || !Array.isArray(oldResponse.data)) {
            return oldResponse;
          }
          return {
            ...oldResponse,
            data: oldResponse.data.map((m) =>
              String(m.id) === String(memberId) ? { ...m, role: nextRole } : m
            ),
          };
        });

        return { previousMembers };
      },
      onSuccess: (_data, variables) => {
        toast.success(`Updated role to ${variables.nextRole}.`);
      },
      onError: (err, _variables, context) => {
        if (context?.previousMembers) {
          queryClient.setQueryData(
            ["workspace-members", workspaceId],
            context.previousMembers
          );
        }
        toast.error(extractApiError(err, "Unable to update member role."));
      },
      onSettled: (_data, error, variables) => {
        setPendingMemberIds((prev) => {
          const next = new Set(prev);
          next.delete(String(variables.memberId));
          return next;
        });
        if (error) {
          invalidateWorkspaceMemberQueries();
        }
      },
    }
  );

  const removeMemberMutation = useMutateApi(
    (memberId) =>
      AxiosInstance.delete(
        `/workspaces/${workspaceId}/members/${memberId}/`
      ),
    {
      invalidateKeys: memberInvalidationKeys,
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: ["friends-discover"],
          refetchType: "all",
        });
        toast.success("Member removed from workspace.");
        setMemberToRemove(null);
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to remove workspace member."));
      },
      onSettled: (_data, _error, memberId) => {
        setPendingMemberIds((prev) => {
          const next = new Set(prev);
          next.delete(String(memberId));
          return next;
        });
      },
    }
  );

  const inviteMutation = useMutateApi(
    (payload) =>
      AxiosInstance.post(`/workspaces/${workspaceId}/invitations/`, payload),
    {
      invalidateKeys: [
        ["workspace-invitations", workspaceId],
        ["workspace-overview", workspaceId],
        ["workspace-detail", workspaceId],
        ["workspace-members", workspaceId],
        ["workspace-dashboard"],
        ["dashboard"],
        ["friends"],
        ["notifications-unread-count"],
        ["notifications-feed"],
      ],
      onSuccess: (response) => {
        const data = response?.data || {};
        handleChange({
          target: { name: "inviteEmail", value: "", type: "text" },
        });

        if (data.token) {
          setGeneratedTokenInfo({
            email: data.email,
            role: data.role,
            token: data.token,
          });
          toast.success(
            data.email_sent
              ? `Invitation emailed to ${data.email}.`
              : `Invitation created for ${data.email}.`
          );
        } else {
          setIsInviteModalOpen(false);
          toast.success(`Invitation sent to ${data.email}.`);
        }
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to send invitation."));
      },
    }
  );

  const revokeInviteMutation = useMutateApi(
    (invitationId) =>
      AxiosInstance.delete(
        `/workspaces/${workspaceId}/invitations/${invitationId}/`
      ),
    {
      invalidateKeys: [
        ["workspace-invitations", workspaceId],
        ["workspace-overview", workspaceId],
        ["workspace-dashboard"],
        ["dashboard"],
        ["friends"],
      ],
      onSuccess: () => {
        toast.success("Invitation revoked.");
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to revoke invitation."));
      },
      onSettled: (_data, _error, invitationId) => {
        setPendingInviteIds((prev) => {
          const next = new Set(prev);
          next.delete(String(invitationId));
          return next;
        });
      },
    }
  );

  const handleToggleRole = (member) => {
    if (pendingMemberIds.has(member.id)) return;
    const nextRole = member.role === "manager" ? "member" : "manager";

    setPendingMemberIds((prev) => {
      const next = new Set(prev);
      next.add(member.id);
      return next;
    });

    toggleRoleMutation.mutate({
      memberId: member.id,
      nextRole,
    });
  };

  const handleConfirmRemoveMember = () => {
    if (!memberToRemove || removeMemberMutation.isPending) return;
    setPendingMemberIds((prev) => {
      const next = new Set(prev);
      next.add(memberToRemove.id);
      return next;
    });
    removeMemberMutation.mutate(memberToRemove.id);
  };

  const handleOpenInviteModal = () => {
    setGeneratedTokenInfo(null);
    setCopiedToken(false);
    setIsInviteModalOpen(true);
  };

  const handleCloseInviteModal = () => {
    setIsInviteModalOpen(false);
    setGeneratedTokenInfo(null);
    setCopiedToken(false);
  };

  const handleCopyInviteToken = async (tokenValue) => {
    try {
      await navigator.clipboard.writeText(tokenValue);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 1800);
    } catch {
      // Fallback if clipboard permission is denied
    }
  };

  const handleInviteSubmit = (e) => {
    e.preventDefault();
    if (inviteMutation.isPending) return;
    const trimmedEmail = values.inviteEmail.trim().toLowerCase();
    if (!trimmedEmail) return;

    inviteMutation.mutate({
      email: trimmedEmail,
      role: values.inviteRole,
    });
  };

  const handleRevokeInvitation = (invitationId) => {
    if (pendingInviteIds.has(invitationId)) return;
    setPendingInviteIds((prev) => {
      const next = new Set(prev);
      next.add(invitationId);
      return next;
    });
    revokeInviteMutation.mutate(invitationId);
  };

  if (isLoading && !membersResponse) {
    return (
      <WorkspaceSkeleton
        variant="members"
        message="Loading workspace members..."
      />
    );
  }

  if (isError || !membersResponse?.data) {
    return (
      <div className="min-h-[calc(100dvh-7.5rem)] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-body-md text-text-muted max-w-md">
          {extractApiError(
            error,
            "We could not load workspace members. Please try again."
          )}
        </p>
        <div className="flex items-center gap-3">
          <SecondaryBtn
            type="button"
            onClick={() => navigate(`/work-space/${workspaceId}`)}
            text="Back to Overview"
            className="px-4 py-2.5 rounded-xl"
          />
          <PrimaryBtn
            type="button"
            onClick={() => refetch()}
            text="Try Again"
            className="px-5 py-2.5 rounded-xl"
          />
        </div>
      </div>
    );
  }

  const apiMembers = Array.isArray(membersResponse.data)
    ? membersResponse.data
    : [];
  const members = apiMembers.map((m) => {
    const name =
      m.full_name ||
      [m.first_name, m.last_name].filter(Boolean).join(" ").trim() ||
      (m.email ? m.email.split("@")[0] : "Member");
    const isOnline = isUserOnline(m.user_id);

    return {
      id: String(m.id),
      userId: String(m.user_id),
      name,
      email: m.email || "",
      role: m.role || "member",
      title:
        m.job_title ||
        (m.role === "manager" ? "Workspace Manager" : "Workspace Member"),
      avatar: m.avatar_url || "",
      online: isOnline,
      status: isOnline ? "Online" : "Offline",
      dotClass: isOnline ? "bg-brand-emerald" : "bg-text-placeholder",
      assignedProjects: Number(m.assigned_projects_count) || 0,
      isSelf: Boolean(userData?.id && String(userData.id) === String(m.user_id)),
    };
  });

  const pendingInvitations = Array.isArray(invitationsResponse?.data)
    ? invitationsResponse.data
    : [];

  const q = searchQuery.trim().toLowerCase();
  const filteredMembers = members.filter((m) => {
    if (roleFilter !== "all" && m.role !== roleFilter) return false;
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q) ||
      m.title.toLowerCase().includes(q)
    );
  });

  const managerCount = members.filter((m) => m.role === "manager").length;
  const memberCount = members.filter((m) => m.role === "member").length;

  return (
    <>
      <Helmet>
        <title>WorkPilot | Manage Members ({workspaceName})</title>
      </Helmet>

      <div className="min-h-[calc(100dvh-7.5rem)] w-full flex-1 flex flex-col min-w-0 surface-level-0 text-text-main selection:bg-brand-orange selection:text-white">
        <main className="max-w-[1440px] w-full min-w-0 mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-5 sm:gap-6">
          {/* Header & KPI Summary */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center shrink-0">
                <FaUsers className="text-lg sm:text-xl" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-headline-sm sm:text-headline-md font-extrabold text-text-main">
                  Workspace Members &amp; Governance
                </h1>
                <p className="text-body-sm text-text-muted">
                  Manage team access tiers, adjust manager permissions, and
                  dispatch invites in {workspaceName}.
                </p>
              </div>
            </div>

            <PrimaryBtn
              type="button"
              onClick={handleOpenInviteModal}
              text="Invite Teammate"
              icon={<FaUserPlus className="text-xs" />}
              position="left"
              className="w-full sm:w-auto min-h-[42px] px-5 py-2.5 sm:py-3 rounded-xl text-label-md sm:text-label-lg shadow-orange-glow justify-center shrink-0"
            />
          </section>

          {/* Search & Filter Bar */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 border border-outline-variant/40 shadow-level-2 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3.5">
            <div className="relative w-full md:flex-1 min-w-0 flex items-center">
              <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchQuery(e.target.value)}
                placeholder="Search by name, corporate email, or role title..."
                className="input-kinetic pl-9 bg-surface-container-lowest h-10"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/40">
              {[
                { id: "all", label: "All Members", count: members.length },
                { id: "manager", label: "Managers", count: managerCount },
                { id: "member", label: "Members", count: memberCount },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoleFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-label-md whitespace-nowrap shrink-0 flex-1 sm:flex-initial justify-center transition-all cursor-pointer ${roleFilter === tab.id
                    ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                    : "text-text-muted hover:text-text-main"
                    }`}
                >
                  <span>{tab.label}</span>
                  <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-card dark:bg-surface-container-highest text-text-muted">
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Members Table & Mobile Cards */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 overflow-hidden">
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-outline-variant/25">
              {filteredMembers.length > 0 ? (
                filteredMembers.map((member) => {
                  const isRoleManager = member.role === "manager";
                  const isSoleManager = isRoleManager && managerCount <= 1;
                  const isPending = pendingMemberIds.has(member.id);

                  return (
                    <div key={member.id} className="p-4 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="relative shrink-0">
                            <MemberAvatar src={member.avatar} name={member.name} />
                            <span
                              className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-panel dark:border-surface-container ${member.dotClass}`}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h3 className="font-bold text-text-main truncate">
                                {member.name}
                              </h3>
                              {member.isSelf && (
                                <span className="px-1.5 py-0.2 rounded bg-brand-cyan/15 text-brand-cyan text-[10px] font-mono font-semibold">
                                  YOU
                                </span>
                              )}
                            </div>
                            <p className="text-body-sm text-text-muted truncate">
                              {member.title}
                            </p>
                            <p className="text-xs font-mono text-text-muted truncate">
                              {member.email}
                            </p>
                          </div>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase font-semibold shrink-0 ${isRoleManager
                            ? "bg-brand-orange/15 text-brand-orange border border-brand-orange/30"
                            : "bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30"
                            }`}
                        >
                          <FaShieldAlt className="text-[9px]" />
                          {member.role}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/25">
                        <div className="flex items-center gap-3 text-xs font-mono text-text-muted">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold ${member.online ? "text-brand-emerald" : "text-text-muted"}`}
                          >
                            <span className={`w-2 h-2 rounded-full ${member.dotClass}`} />
                            {member.status}
                          </span>
                          <span>•</span>
                          <span>{member.assignedProjects} Active Projects</span>
                        </div>

                        <div className="flex items-center gap-2 ml-auto">
                          <button
                            type="button"
                            disabled={isPending || isSoleManager}
                            onClick={() => handleToggleRole(member)}
                            title={
                              isSoleManager
                                ? "Workspace requires at least one active manager"
                                : "Toggle Manager / Member permission"
                            }
                            className="px-3 py-1.5 min-h-[36px] rounded-lg bg-card hover:bg-brand-orange hover:text-white text-text-main text-xs font-mono font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            Make {isRoleManager ? "Member" : "Manager"}
                          </button>

                          <button
                            type="button"
                            disabled={isPending || member.isSelf || isSoleManager}
                            onClick={() => setMemberToRemove(member)}
                            aria-label="Remove teammate from workspace"
                            className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <FaTrashAlt className="text-xs" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-12 px-4 text-center text-text-muted">
                  No workspace members found matching your search.
                </div>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant/40 bg-surface-container-low text-label-caps text-text-muted">
                    <th className="py-3.5 px-5">Teammate</th>
                    <th className="py-3.5 px-5">Governance Role</th>
                    <th className="py-3.5 px-5">Status</th>
                    <th className="py-3.5 px-5">Assigned Projects</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/25 text-body-md">
                  {filteredMembers.length > 0 ? (
                    filteredMembers.map((member) => {
                      const isRoleManager = member.role === "manager";
                      const isSoleManager = isRoleManager && managerCount <= 1;
                      const isPending = pendingMemberIds.has(member.id);

                      return (
                        <tr
                          key={member.id}
                          className="table-row-kinetic transition-colors"
                        >
                          <td className="py-4 px-5">
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="relative shrink-0">
                                <MemberAvatar
                                  src={member.avatar}
                                  name={member.name}
                                />
                                <span
                                  className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-panel dark:border-surface-container ${member.dotClass}`}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <h3 className="font-bold text-text-main truncate">
                                    {member.name}
                                  </h3>
                                  {member.isSelf && (
                                    <span className="px-1.5 py-0.2 rounded bg-brand-cyan/15 text-brand-cyan text-[10px] font-mono font-semibold">
                                      YOU
                                    </span>
                                  )}
                                </div>
                                <p className="text-body-sm text-text-muted truncate">
                                  {member.title} •{" "}
                                  <span className="font-mono text-xs">
                                    {member.email}
                                  </span>
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-4 px-5">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-label-caps ${isRoleManager
                                ? "bg-brand-orange/15 text-brand-orange border border-brand-orange/30"
                                : "bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30"
                                }`}
                            >
                              <FaShieldAlt className="text-[10px]" />
                              {member.role}
                            </span>
                          </td>

                          <td className="py-4 px-5 font-mono text-xs">
                            <span
                              className={`inline-flex items-center gap-1.5 font-semibold ${member.online
                                ? "text-brand-emerald"
                                : "text-text-muted"
                                }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${member.dotClass}`}
                              />
                              {member.status}
                            </span>
                          </td>

                          <td className="py-4 px-5 font-mono font-bold text-text-main">
                            {member.assignedProjects} Active
                          </td>

                          <td className="py-4 px-5 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isPending || isSoleManager}
                                onClick={() => handleToggleRole(member)}
                                title={
                                  isSoleManager
                                    ? "Workspace requires at least one active manager"
                                    : "Toggle Manager / Member permission"
                                }
                                className="px-3 py-1.5 rounded-lg bg-card hover:bg-brand-orange hover:text-white text-text-main text-xs font-mono font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                Make {isRoleManager ? "Member" : "Manager"}
                              </button>

                              <button
                                type="button"
                                disabled={
                                  isPending || member.isSelf || isSoleManager
                                }
                                onClick={() => setMemberToRemove(member)}
                                aria-label="Remove teammate from workspace"
                                title={
                                  member.isSelf
                                    ? "You cannot remove yourself"
                                    : isSoleManager
                                      ? "Cannot remove the last active manager"
                                      : "Remove from workspace"
                                }
                                className="p-2 rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                <FaTrashAlt className="text-xs" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-text-muted">
                        No workspace members found matching your search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Pending Invitations Section */}
          {pendingInvitations.length > 0 && (
            <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <FaClock className="text-brand-orange text-sm" />
                  <h2 className="text-title-md font-bold text-text-main">
                    Pending Invitations ({pendingInvitations.length})
                  </h2>
                </div>
                <span className="text-xs font-mono text-text-muted">
                  Awaiting acceptance
                </span>
              </div>

              <div className="divide-y divide-outline-variant/25 border border-outline-variant/30 rounded-xl overflow-hidden bg-surface-container-lowest/50">
                {pendingInvitations.map((inv) => {
                  const invId = String(inv.id);
                  const isRevoking = pendingInviteIds.has(invId);
                  return (
                    <div
                      key={invId}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-brand-orange/15 text-brand-orange flex items-center justify-center shrink-0">
                          <FaEnvelope className="text-xs" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-body-md font-semibold text-text-main truncate">
                            {inv.email}
                          </p>
                          <p className="text-xs text-text-muted font-mono">
                            Invited by {inv.invited_by_name} •{" "}
                            {formatRelativeTime(inv.created_at)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono uppercase font-semibold bg-card dark:bg-surface-container-highest text-text-muted border border-outline-variant/40">
                          {inv.role}
                        </span>
                        <button
                          type="button"
                          disabled={isRevoking}
                          onClick={() => handleRevokeInvitation(invId)}
                          className="px-3 py-1 rounded-lg bg-error/10 hover:bg-error text-error hover:text-white text-xs font-mono font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {isRevoking ? "Revoking..." : "Revoke"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </main>

        {/* =========================================================
            INVITE TEAMMATE MODAL
           ========================================================= */}
        {isInviteModalOpen && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) handleCloseInviteModal();
            }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
          >
            <div className="relative w-full max-w-md max-h-[90dvh] flex flex-col bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden">
              <div className="shrink-0 px-5 sm:px-6 pt-5 pb-4 flex items-center justify-between gap-3 border-b border-outline-variant/30">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center shrink-0">
                    <FaEnvelope className="text-sm" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-headline-sm font-bold text-on-surface">
                      Invite Teammate
                    </h3>
                    <p className="text-body-sm text-on-surface-variant truncate">
                      Send an invitation token to join {workspaceName}.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCloseInviteModal}
                  className="text-on-surface-variant hover:text-on-surface p-2 rounded-lg cursor-pointer shrink-0"
                >
                  <FaTimes />
                </button>
              </div>

              {generatedTokenInfo ? (
                <div className="flex flex-col flex-1 min-h-0">
                  <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-4">
                    <div className="p-4 rounded-xl bg-brand-emerald/10 border border-brand-emerald/30 flex flex-col gap-2">
                      <div className="flex items-center gap-2 text-brand-emerald font-semibold text-body-md">
                        <FaCheck className="text-xs shrink-0" />
                        <span className="break-all">
                          Invitation generated for {generatedTokenInfo.email} (
                          {generatedTokenInfo.role})
                        </span>
                      </div>
                      <p className="text-body-sm text-text-muted">
                        Share this invitation token so they can join from their
                        Workspaces page:
                      </p>
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant/40">
                        <code className="text-xs font-mono text-brand-orange truncate min-w-0">
                          {generatedTokenInfo.token}
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyInviteToken(generatedTokenInfo.token)
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-card hover:bg-brand-orange hover:text-white text-xs font-mono font-semibold transition-colors cursor-pointer shrink-0"
                        >
                          {copiedToken ? (
                            <>
                              <FaCheck className="text-[10px]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <FaCopy className="text-[10px]" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-outline-variant/30 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 bg-surface-container">
                    <SecondaryBtn
                      type="button"
                      onClick={() => setGeneratedTokenInfo(null)}
                      text="Invite Another"
                      className="px-4 py-2.5 sm:py-2 rounded-lg text-xs justify-center"
                    />
                    <PrimaryBtn
                      type="button"
                      onClick={handleCloseInviteModal}
                      text="Done"
                      className="px-5 py-2.5 sm:py-2 rounded-lg text-xs justify-center"
                    />
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleInviteSubmit}
                  className="flex flex-col flex-1 min-h-0"
                >
                  <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-label-md text-on-surface">
                        Corporate Email Address{" "}
                        <span className="text-brand-orange">*</span>
                      </label>
                      <input
                        ref={inviteInputRef}
                        type="email"
                        name="inviteEmail"
                        required
                        value={values.inviteEmail}
                        onChange={handleChange}
                        placeholder="teammate@company.com"
                        className="input-kinetic bg-surface-container-lowest"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-label-md text-on-surface">
                        Initial Access Tier
                      </label>
                      <select
                        name="inviteRole"
                        value={values.inviteRole}
                        onChange={handleChange}
                        className="input-kinetic bg-surface-container-lowest"
                      >
                        <option value="member">Member (Standard Access)</option>
                        <option value="manager">Manager (Admin Access)</option>
                      </select>
                    </div>
                  </div>

                  <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-outline-variant/30 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 bg-surface-container">
                    <GhostBtn
                      type="button"
                      onClick={handleCloseInviteModal}
                      text="Cancel"
                      className="px-4 py-2.5 sm:py-2 rounded-lg justify-center"
                    />
                    <PrimaryBtn
                      type="submit"
                      disabled={inviteMutation.isPending}
                      text={
                        inviteMutation.isPending
                          ? "Sending Invite..."
                          : "Send Invitation"
                      }
                      icon={
                        inviteMutation.isPending && (
                          <FaSpinner className="text-xs animate-spin" />
                        )
                      }
                      position="left"
                      className="px-5 py-2.5 rounded-lg shadow-orange-glow justify-center disabled:opacity-60"
                    />
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {/* =========================================================
            CONFIRM REMOVE MEMBER MODAL
           ========================================================= */}
        {memberToRemove && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && !removeMemberMutation.isPending) {
                setMemberToRemove(null);
              }
            }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
          >
            <div className="w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl">
              <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-error/15 border border-error/30 text-error flex items-center justify-center shrink-0">
                  <FaExclamationTriangle className="text-base" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-headline-sm font-bold text-text-main">
                    Remove Teammate
                  </h3>
                  <p className="text-body-sm text-text-muted mt-1 break-words">
                    Remove{" "}
                    <strong className="text-text-main">
                      {memberToRemove.name}
                    </strong>{" "}
                    ({memberToRemove.email}) from {workspaceName}? Open tasks
                    assigned to them will be unassigned.
                  </p>
                </div>
              </div>

              <div className="shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 px-5 sm:px-6 py-4 border-t border-outline-variant/30 bg-panel/95 dark:bg-surface-container">
                <GhostBtn
                  type="button"
                  disabled={removeMemberMutation.isPending}
                  onClick={() => setMemberToRemove(null)}
                  text="Cancel"
                  className="px-4 py-2.5 sm:py-2 rounded-lg justify-center"
                />
                <button
                  type="button"
                  disabled={removeMemberMutation.isPending}
                  onClick={handleConfirmRemoveMember}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-error hover:brightness-110 text-white text-label-md font-semibold transition-all cursor-pointer disabled:opacity-60"
                >
                  {removeMemberMutation.isPending && (
                    <FaSpinner className="text-xs animate-spin" />
                  )}
                  <span>
                    {removeMemberMutation.isPending
                      ? "Removing..."
                      : "Remove Member"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default ManageMembers;
