import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { FaBuilding, FaLink, FaSpinner, FaTimes } from "react-icons/fa";
import AxiosInstance from "../configs/AxiosInstance";
import { PrimaryBtn, SecondaryBtn } from "../configs/UseBtn";
import {
    extractApiError,
    getWorkspaceInvalidationKeys,
    syncWorkspaceCaches,
} from "../configs/workspaceHelpers";
import { useMutateApi } from "../coustom-hooks/UseCallApi";
import useForm from "../coustom-hooks/UseForm";

const paletteColors = [
    { id: "orange", label: "Orange", hex: "#ff6a00" },
    { id: "cyan", label: "Cyan", hex: "#00a6e0" },
    { id: "emerald", label: "Emerald", hex: "#00ae78" },
    { id: "crimson", label: "Crimson", hex: "#93000a" },
];

const teamSizes = [
    { label: "Just me", value: "solo" },
    { label: "2 - 10", value: "small" },
    { label: "11 - 50", value: "medium" },
    { label: "50+", value: "large" },
];

const getInitials = (name) => {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    if (parts.length === 1 && parts[0].length > 0) {
        return parts[0].substring(0, 2).toUpperCase();
    }
    return "WP";
};

const CreateWorkSpace = ({ setActiveModal }) => {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const redirectTimerRef = useRef(null);

    // Create Workspace Form State
    const [selectedColor, setSelectedColor] = useState("#ff6a00");
    const [createStatus, setCreateStatus] = useState("idle"); // "idle" | "loading" | "ready"
    const [selectedTeamSize, setSelectedTeamSize] = useState("solo");
    const [errorMessage, setErrorMessage] = useState("");

    const { values, handleChange } = useForm({
        workspaceName: "",
        workspaceDesc: "",
    });

    useEffect(() => {
        return () => {
            if (redirectTimerRef.current) {
                clearTimeout(redirectTimerRef.current);
            }
        };
    }, []);

    const createWorkspaceMutation = useMutateApi(
        (payload) => AxiosInstance.post("/workspaces/", payload),
        {
            invalidateKeys: (response) =>
                getWorkspaceInvalidationKeys(response?.data?.id, {
                    includeNotifications: true,
                    includeSocial: true,
                }),
            onSuccess: async (response) => {
                const createdWorkspace = response?.data;
                await syncWorkspaceCaches(
                    queryClient,
                    createdWorkspace,
                    createdWorkspace?.role || "manager",
                    { skipInvalidate: true }
                );
                setCreateStatus("ready");
                toast.success(
                    `Workspace "${createdWorkspace?.name || values.workspaceName.trim()}" created!`
                );

                redirectTimerRef.current = setTimeout(() => {
                    setActiveModal(null);
                    if (createdWorkspace?.id) {
                        navigate(`/work-space/${createdWorkspace.id}`);
                    } else {
                        navigate("/work-space");
                    }
                }, 350);
            },
            onError: (error) => {
                const message = extractApiError(
                    error,
                    "Unable to create workspace. Please try again."
                );
                setErrorMessage(message);
                setCreateStatus("idle");
                toast.error(message);
            },
        }
    );

    // Derived Slug Preview
    const trimmedName = values.workspaceName.trim().toLowerCase();
    const slugPreview = trimmedName
        ? trimmedName.replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") ||
        "workspace"
        : "new-workspace";

    const isBusy = createStatus !== "idle";

    const handleClose = () => {
        if (isBusy) return;
        setActiveModal(null);
    };

    const handleCreateSubmit = (e) => {
        e.preventDefault();
        if (isBusy) return;

        const cleanName = values.workspaceName.trim();
        if (!cleanName) {
            setErrorMessage("Workspace name cannot be empty.");
            return;
        }

        setErrorMessage("");
        setCreateStatus("loading");

        createWorkspaceMutation.mutate({
            name: cleanName,
            description: values.workspaceDesc.trim(),
            avatar_color: selectedColor,
            estimated_team_size: selectedTeamSize,
        });
    };

    return (
        <div
            onClick={(e) => {
                if (e.target === e.currentTarget) handleClose();
            }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md transition-opacity duration-200"
        >
            <div className="relative w-full max-w-xl max-h-[90dvh] bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
                {/* Glow Corner */}
                <div className="absolute -top-16 -right-16 w-48 h-48 bg-primary-container/20 rounded-full blur-2xl pointer-events-none" />

                {/* Modal Header */}
                <div className="shrink-0 px-5 sm:px-6 pt-5 pb-4 border-b border-outline-variant/25 flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-linear-to-b from-[#FF7A00] to-[#FF5500] flex items-center justify-center text-white shadow-md shrink-0">
                            <FaBuilding className="text-lg" />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-headline-sm sm:text-headline-md text-on-surface truncate">
                                Create New Workspace
                            </h3>
                            <p className="text-body-sm text-on-surface-variant truncate">
                                Deploy an operational environment in seconds.
                            </p>
                        </div>
                    </div>
                    <button
                        aria-label="Close dialog"
                        type="button"
                        disabled={isBusy}
                        onClick={handleClose}
                        className="text-on-surface-variant hover:text-on-surface p-2 rounded-md transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                    >
                        <FaTimes className="text-lg" />
                    </button>
                </div>

                {/* Modal Body */}
                <form
                    onSubmit={handleCreateSubmit}
                    className="flex flex-col flex-1 min-h-0"
                >
                    <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-5 sm:px-6 py-4 flex flex-col gap-4">
                    {errorMessage && (
                        <div className="px-3.5 py-2.5 rounded-lg bg-error-container/20 border border-error/40 text-error text-body-sm">
                            {errorMessage}
                        </div>
                    )}

                    {/* Name & Live Slug Preview */}
                    <div className="flex flex-col gap-1.5">
                        <label
                            htmlFor="input-workspace-name"
                            className="text-label-md text-on-surface flex flex-wrap items-center justify-between gap-1.5"
                        >
                            <span>
                                Workspace Name <span className="text-primary">*</span>
                            </span>
                            <span className="text-label-caps text-on-surface-variant">
                                Visible to all members
                            </span>
                        </label>
                        <input
                            id="input-workspace-name"
                            type="text"
                            required
                            maxLength={120}
                            disabled={isBusy}
                            name="workspaceName"
                            value={values.workspaceName}
                            onChange={(e) => {
                                if (errorMessage) setErrorMessage("");
                                handleChange(e);
                            }}
                            placeholder="e.g. Acme Engineering or Core Infrastructure"
                            className="w-full px-4 py-2.5 rounded-lg bg-surface-container-lowest text-on-surface text-body-md border border-outline-variant/40 placeholder:text-on-surface-variant/40 focus:outline-none focus:ring-2 focus:ring-primary-container shadow-inner disabled:opacity-70"
                        />
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1 bg-surface-container-highest/60 rounded text-xs font-mono text-on-surface-variant">
                            <div className="flex items-center gap-1.5 min-w-0">
                                <FaLink className="text-xs text-primary shrink-0" />
                                <span className="shrink-0">workpilot.com/</span>
                                <span className="text-primary font-semibold truncate">
                                    {slugPreview}
                                </span>
                            </div>
                            <span className="text-[10px] text-on-surface-variant/70 shrink-0">
                                + unique suffix
                            </span>
                        </div>
                    </div>

                    {/* Description */}
                    <div className="flex flex-col gap-1.5">
                        <label
                            htmlFor="input-workspace-desc"
                            className="text-label-md text-on-surface"
                        >
                            Description{" "}
                            <span className="text-on-surface-variant text-label-caps">
                                (Optional)
                            </span>
                        </label>
                        <textarea
                            id="input-workspace-desc"
                            rows={2}
                            disabled={isBusy}
                            name="workspaceDesc"
                            value={values.workspaceDesc}
                            onChange={handleChange}
                            placeholder="Briefly describe the purpose of this workspace..."
                            className="w-full px-4 py-2 rounded-lg bg-surface-container-lowest text-on-surface text-body-md border border-outline-variant/40 placeholder:text-on-surface-variant/40 focus:outline-none focus:ring-2 focus:ring-primary-container resize-none shadow-inner disabled:opacity-70"
                        />
                    </div>

                    {/* Avatar Icon Selector */}
                    <div className="flex flex-col gap-1.5">
                        <span className="text-label-md text-on-surface">
                            Workspace Avatar Palette
                        </span>
                        <div className="flex flex-wrap items-center gap-3">
                            <div
                                style={{ backgroundColor: selectedColor }}
                                className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-white text-headline-sm transition-colors shrink-0"
                            >
                                {getInitials(values.workspaceName)}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {paletteColors.map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        disabled={isBusy}
                                        aria-label={`Select ${item.label} accent color`}
                                        onClick={() => setSelectedColor(item.hex)}
                                        style={{ backgroundColor: item.hex }}
                                        className={`w-6 h-6 rounded-full ring-offset-2 ring-offset-surface-container focus:outline-none cursor-pointer transition-all disabled:cursor-not-allowed ${selectedColor === item.hex ? "ring-2 ring-primary" : ""
                                            }`}
                                    />
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Team Size Selector */}
                    <div className="flex flex-col gap-1.5">
                        <span className="text-label-md text-on-surface">
                            Estimated Team Scope
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {teamSizes.map((size) => (
                                <button
                                    key={size.value}
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setSelectedTeamSize(size.value)}
                                    className={`py-2 rounded-lg text-label-md text-center transition-colors cursor-pointer disabled:cursor-not-allowed ${selectedTeamSize === size.value
                                            ? "bg-surface-container-high text-on-surface font-semibold border border-outline-variant/40"
                                            : "bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-high"
                                        }`}
                                >
                                    {size.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    </div>

                    {/* Modal Footer Actions */}
                    <div className="shrink-0 px-5 sm:px-6 py-4 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 border-t border-outline-variant/25 bg-surface-container">
                        <SecondaryBtn
                            type="button"
                            disabled={isBusy}
                            onClick={handleClose}
                            text="Cancel"
                            className="px-4 py-2.5 rounded-lg justify-center disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                        <PrimaryBtn
                            type="submit"
                            disabled={isBusy}
                            className="px-6 py-2.5 sm:py-3 rounded-lg gap-2 shadow-md justify-center disabled:cursor-not-allowed disabled:opacity-70"
                            icon={
                                createStatus === "loading" ? (
                                    <FaSpinner className="text-base animate-spin" />
                                ) : null
                            }
                            text={
                                createStatus === "loading"
                                    ? "Provisioning..."
                                    : createStatus === "ready"
                                        ? "Workspace Ready!"
                                        : "Create Workspace"
                            }
                        />
                    </div>
                </form>
            </div>
        </div>
    );
};

export default React.memo(CreateWorkSpace);
