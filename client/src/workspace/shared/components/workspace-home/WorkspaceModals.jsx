import { memo, useState } from "react";
import { FaPlus, FaSpinner, FaTimes, FaUserCheck } from "react-icons/fa";
import { toast } from "react-toastify";
import { GhostBtn, PrimaryBtn } from "../../../../configs/UseBtn";

const WorkspaceModals = memo(
    ({
        projects,
        isPending,
        onClose,
        onNavigateProjects,
        onCreateTask,
    }) => {
        const defaultProject = projects[0] || null;
        const [taskTitle, setTaskTitle] = useState("");
        const [taskDescription, setTaskDescription] = useState("");
        const [taskProject, setTaskProject] = useState(() => defaultProject?.id || "");
        const [taskAssignee, setTaskAssignee] = useState(
            () => defaultProject?.members[0]?.membershipId || ""
        );
        const [taskPriority, setTaskPriority] = useState("high");
        const [taskStatus, setTaskStatus] = useState("in_progress");
        const [taskDue, setTaskDue] = useState("");

        const selectedModalProject =
            projects.find((p) => p.id === taskProject) || defaultProject;
        const modalAssigneeOptions = selectedModalProject?.members || [];

        const handleProjectSelectChange = (e) => {
            const nextProjectId = e.target.value;
            setTaskProject(nextProjectId);
            const nextProject = projects.find((p) => p.id === nextProjectId);
            const stillValid = nextProject?.members.some(
                (m) => m.membershipId === taskAssignee
            );
            if (!stillValid) {
                setTaskAssignee(nextProject?.members[0]?.membershipId || "");
            }
        };

        const handleSubmit = (e) => {
            e.preventDefault();
            if (isPending) return;
            const targetProject = selectedModalProject;
            if (!targetProject) {
                toast.error("Create a project first before assigning tasks.");
                return;
            }
            const trimmedTitle = taskTitle.trim();
            if (!trimmedTitle) return;

            onCreateTask({
                projectId: targetProject.id,
                payload: {
                    title: trimmedTitle,
                    description: taskDescription.trim(),
                    assigned_to_id: taskAssignee || null,
                    priority: taskPriority,
                    status: taskStatus,
                    due_date: taskDue ? `${taskDue}T23:59:59Z` : null,
                },
            });
        };

        return (
            <div
                onClick={(e) => {
                    if (e.target === e.currentTarget && !isPending) onClose();
                }}
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md"
            >
                <div className="w-full max-w-[40vw] bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl p-6 flex flex-col gap-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-lg bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center">
                                <FaUserCheck className="text-sm" />
                            </div>
                            <div>
                                <h3 className="text-headline-sm text-text-main font-bold">
                                    Create &amp; Assign Task
                                </h3>
                                <p className="text-body-sm text-text-muted">
                                    Manager-only dispatch to project contributors
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="text-text-muted hover:text-text-main p-1 cursor-pointer"
                        >
                            <FaTimes />
                        </button>
                    </div>

                    {projects.length === 0 ? (
                        <div className="py-6 text-center flex flex-col items-center gap-3">
                            <p className="text-body-md text-text-muted">
                                You need at least one project in this workspace before
                                creating tasks.
                            </p>
                            <div className="flex items-center gap-2">
                                <GhostBtn
                                    type="button"
                                    onClick={onClose}
                                    text="Close"
                                    className="px-4 py-2 rounded-lg"
                                />
                                <PrimaryBtn
                                    type="button"
                                    onClick={() => {
                                        onClose();
                                        onNavigateProjects();
                                    }}
                                    text="Go to Projects"
                                    className="px-4 py-2 rounded-lg"
                                />
                            </div>
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                            <div className="flex flex-col gap-1.5">
                                <label className="text-label-md text-text-main">
                                    Task Title <span className="text-brand-orange">*</span>
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={taskTitle}
                                    onChange={(e) => setTaskTitle(e.target.value)}
                                    placeholder="e.g. Implement OAuth2 PKCE token refresh flow"
                                    className="input-kinetic"
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <label className="text-label-md text-text-main">
                                    Description
                                </label>
                                <textarea
                                    rows={2}
                                    value={taskDescription}
                                    onChange={(e) => setTaskDescription(e.target.value)}
                                    placeholder="Optional technical context or acceptance criteria..."
                                    className="w-full p-3 rounded-lg bg-canvas border border-outline-variant text-text-main text-body-md focus:border-brand-orange focus:outline-none resize-none"
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-label-md text-text-main">
                                        Target Project
                                    </label>
                                    <select
                                        value={selectedModalProject?.id || ""}
                                        onChange={handleProjectSelectChange}
                                        className="input-kinetic"
                                    >
                                        {projects.map((p) => (
                                            <option key={p.id} value={p.id}>
                                                {p.code} • {p.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <label className="text-label-md text-text-main">
                                        Assign To Member
                                    </label>
                                    <select
                                        value={taskAssignee}
                                        onChange={(e) => setTaskAssignee(e.target.value)}
                                        className="input-kinetic"
                                    >
                                        <option value="">Unassigned</option>
                                        {modalAssigneeOptions.map((member) => (
                                            <option
                                                key={member.membershipId}
                                                value={member.membershipId}
                                            >
                                                {member.fullName} (
                                                {member.jobTitle || member.workspaceRole})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-label-md text-text-main">
                                        Priority Level
                                    </label>
                                    <select
                                        value={taskPriority}
                                        onChange={(e) => setTaskPriority(e.target.value)}
                                        className="input-kinetic"
                                    >
                                        <option value="urgent">Urgent Priority</option>
                                        <option value="high">High Priority</option>
                                        <option value="medium">Medium Priority</option>
                                        <option value="low">Low Priority</option>
                                    </select>
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <label className="text-label-md text-text-main">
                                        Initial Status
                                    </label>
                                    <select
                                        value={taskStatus}
                                        onChange={(e) => setTaskStatus(e.target.value)}
                                        className="input-kinetic"
                                    >
                                        <option value="todo">To Do</option>
                                        <option value="in_progress">In Progress</option>
                                        <option value="in_review">In Review</option>
                                    </select>
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <label className="text-label-md text-text-main">
                                        Due Date
                                    </label>
                                    <input
                                        type="date"
                                        value={taskDue}
                                        onChange={(e) => setTaskDue(e.target.value)}
                                        className="input-kinetic"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-outline-variant/30">
                                <GhostBtn
                                    type="button"
                                    onClick={onClose}
                                    text="Cancel"
                                    className="px-4 py-2 rounded-lg"
                                />
                                <PrimaryBtn
                                    type="submit"
                                    disabled={isPending}
                                    text={
                                        isPending
                                            ? "Dispatching..."
                                            : "Dispatch & Assign"
                                    }
                                    icon={
                                        isPending ? (
                                            <FaSpinner className="text-xs animate-spin" />
                                        ) : (
                                            <FaPlus className="text-xs" />
                                        )
                                    }
                                    position="left"
                                    className="px-5 py-2.5 rounded-lg disabled:opacity-60"
                                />
                            </div>
                        </form>
                    )}
                </div>
            </div>
        );
    }
);

WorkspaceModals.displayName = "WorkspaceModals";

export default WorkspaceModals;