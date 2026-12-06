from notifications.realtime import emit_realtime_event, is_realtime_enabled
from workspaces.services import get_workspace_member_user_ids


def emit_project_membership_changed(
    *,
    workspace,
    project,
    action,
    actor_id,
    membership_id=None,
    target_user_id=None,
):
    """Notify active workspace members when a project membership or board access changes."""
    if not is_realtime_enabled():
        return

    member_ids = get_workspace_member_user_ids(workspace)
    targets = list(
        dict.fromkeys(
            [
                *member_ids,
                *([str(actor_id)] if actor_id else []),
                *([str(target_user_id)] if target_user_id else []),
            ]
        )
    )
    if not targets:
        return

    emit_realtime_event(
        event="project:membership_changed",
        user_ids=targets,
        payload={
            "workspace_id": str(workspace.id),
            "project_id": str(project.id),
            "project_name": project.name,
            "action": action,
            "actor_id": str(actor_id) if actor_id else None,
            "membership_id": str(membership_id) if membership_id else None,
            "user_id": str(target_user_id) if target_user_id else None,
        },
        on_commit=True,
    )
