import logging
from smtplib import SMTPAuthenticationError, SMTPException, SMTPServerDisconnected

import requests as http_requests
from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.utils.html import escape
from rest_framework import status
from rest_framework.exceptions import APIException

logger = logging.getLogger(__name__)

EMAILJS_API_URL = "https://api.emailjs.com/api/v1.0/email/send"


class EmailDeliveryError(APIException):
    """Raised when an invitation or transactional email fails to send."""

    status_code = status.HTTP_502_BAD_GATEWAY
    default_detail = (
        "Failed to send email. Please verify your email configuration and try again."
    )
    default_code = "email_delivery_failed"


def _is_production_env():
    return bool(getattr(settings, "IS_PRODUCTION", False))


def send_via_emailjs(template_id: str, template_params: dict) -> bool:
    """Send a transactional email over HTTPS via EmailJS without blocking callers."""
    service_id = (getattr(settings, "EMAILJS_SERVICE_ID", "") or "").strip()
    public_key = (getattr(settings, "EMAILJS_PUBLIC_KEY", "") or "").strip()
    private_key = (getattr(settings, "EMAILJS_PRIVATE_KEY", "") or "").strip()
    cleaned_template_id = (template_id or "").strip()

    if not all([service_id, cleaned_template_id, public_key, private_key]):
        logger.warning(
            "EmailJS configuration is incomplete; skipping EmailJS delivery for template '%s'.",
            cleaned_template_id or "<unset>",
        )
        return False

    payload = {
        "service_id": service_id,
        "template_id": cleaned_template_id,
        "user_id": public_key,
        "accessToken": private_key,
        "template_params": dict(template_params or {}),
    }

    try:
        response = http_requests.post(
            EMAILJS_API_URL,
            json=payload,
            headers={"Content-Type": "application/json"},
            timeout=10,
        )
        if 200 <= response.status_code < 300:
            return True

        logger.error(
            "EmailJS request failed for template '%s' with HTTP %s: %s",
            cleaned_template_id,
            response.status_code,
            response.text[:300],
        )
        return False
    except http_requests.RequestException as exc:
        logger.exception(
            "EmailJS network error sending template '%s': %s",
            cleaned_template_id,
            exc,
        )
        return False
    except Exception:
        logger.exception(
            "Unexpected EmailJS error sending template '%s'",
            cleaned_template_id,
        )
        return False


def _send_templated_email(
    *,
    subject,
    text_body,
    html_body,
    recipient_list,
    raise_on_error=False,
):
    """Send a multipart plain-text + HTML email through Django's default mailer."""
    message = EmailMultiAlternatives(
        subject=subject,
        body=text_body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=recipient_list,
    )
    message.attach_alternative(html_body, "text/html")

    try:
        message.send(using="default")
        return True
    except SMTPAuthenticationError as exc:
        logger.exception(
            "SMTP authentication failed sending email '%s' to %s",
            subject,
            recipient_list,
        )
        if raise_on_error:
            raise EmailDeliveryError(
                detail="SMTP authentication failed. Verify EMAIL_USER and your Google App Password in backend/.env."
            ) from exc
        return False
    except SMTPServerDisconnected as exc:
        logger.exception(
            "SMTP connection closed unexpectedly sending email '%s' to %s",
            subject,
            recipient_list,
        )
        if raise_on_error:
            raise EmailDeliveryError(
                detail="SMTP server closed the connection (check EMAIL_USER and Google App Password in backend/.env)."
            ) from exc
        return False
    except (SMTPException, OSError) as exc:
        logger.exception("SMTP failure sending email '%s' to %s", subject, recipient_list)
        if raise_on_error:
            raise EmailDeliveryError() from exc
        return False
    except Exception as exc:
        logger.exception("Unexpected error sending email '%s' to %s", subject, recipient_list)
        if raise_on_error:
            raise EmailDeliveryError() from exc
        return False


def _render_email_shell(*, heading, preheader, body_html, footer_note):
    """Wrap email content in a consistent WorkPilot Kinetic Horizon HTML shell."""
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{escape(heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#0b1326;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f8fafc;">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;">{escape(preheader)}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0b1326;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#131b2e;border:1px solid #2d3449;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px;background:linear-gradient(135deg,#171f33 0%,#0f172a 100%);border-bottom:1px solid #2d3449;">
              <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:rgba(255,106,0,0.15);border:1px solid rgba(255,106,0,0.35);color:#ff7a00;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">
                WorkPilot
              </span>
              <h1 style="margin:12px 0 0;font-size:22px;line-height:1.3;font-weight:800;color:#f8fafc;">
                {escape(heading)}
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;font-size:15px;line-height:1.6;color:#cbd5e1;">
              {body_html}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#0f172a;border-top:1px solid #2d3449;font-size:12px;line-height:1.5;color:#64748b;">
              {escape(footer_note)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def send_welcome_email(user):
    """Send a welcome email when a user creates their WorkPilot account for the first time."""
    if not user or not getattr(user, "email", None):
        return False

    display_name = user.get_full_name() or user.email.split("@")[0]
    frontend_url = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
    onboarding_url = f"{frontend_url}/work-space"
    subject = "Welcome to WorkPilot — Your workspace hub is ready"

    if _is_production_env():
        return send_via_emailjs(
            getattr(settings, "WELCOME_MAIL_TEMP_ID", ""),
            {
                "to_email": user.email,
                "email": user.email,
                "to_name": display_name,
                "name": display_name,
                "from_name": "WorkPilot",
                "app_url": onboarding_url,
                "action_url": onboarding_url,
                "subject": subject,
                "message": "Welcome to WorkPilot! Your account has been created successfully.",
            },
        )

    text_body = (
        f"Hi {display_name},\n\n"
        "Welcome to WorkPilot! Your account has been created successfully.\n\n"
        "Here is what you can do next:\n"
        "- Create a new team workspace or join an existing one with an invitation token.\n"
        "- Organize projects, assign tasks, and track team progress in real time.\n\n"
        f"Open WorkPilot: {onboarding_url}\n\n"
        "Glad to have you on board,\n"
        "The WorkPilot Team"
    )

    body_html = f"""
      <p style="margin:0 0 16px;color:#f8fafc;font-size:16px;">Hi <strong>{escape(display_name)}</strong>,</p>
      <p style="margin:0 0 16px;">
        Welcome to <strong>WorkPilot</strong>! Your account (<span style="color:#38bdf8;">{escape(user.email)}</span>) has been created and is ready to go.
      </p>
      <div style="margin:20px 0;padding:16px 18px;background-color:#0b1326;border:1px solid #2d3449;border-radius:12px;">
        <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#f8fafc;text-transform:uppercase;letter-spacing:0.05em;">
          Quick Start
        </p>
        <ul style="margin:0;padding-left:18px;color:#cbd5e1;font-size:14px;">
          <li style="margin-bottom:6px;">Create a dedicated workspace for your squad or join with an invitation token.</li>
          <li style="margin-bottom:6px;">Launch projects, assign tasks, and monitor sprint progress in real time.</li>
          <li>Collaborate seamlessly with managers and contributors across teams.</li>
        </ul>
      </div>
      <div style="margin:24px 0 8px;">
        <a href="{escape(onboarding_url)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:linear-gradient(180deg,#ff7a00 0%,#ff5500 100%);color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;">
          Open WorkPilot
        </a>
      </div>
    """

    html_body = _render_email_shell(
        heading="Welcome to WorkPilot",
        preheader="Your WorkPilot account is ready — create or join a workspace to get started.",
        body_html=body_html,
        footer_note="You received this email because a WorkPilot account was registered with this email address.",
    )

    return _send_templated_email(
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        recipient_list=[user.email],
        raise_on_error=False,
    )


def send_friend_request_email(*, sender, receiver):
    """Notify a user via email when someone sends them a WorkPilot friend request."""
    if not sender or not receiver or not getattr(receiver, "email", None):
        return False

    try:
        receiver_name = receiver.get_full_name() or receiver.email.split("@")[0]
        sender_name = sender.get_full_name() or (
            sender.email.split("@")[0] if getattr(sender, "email", None) else "Someone"
        )
        sender_email = getattr(sender, "email", "") or ""
        frontend_url = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
        action_url = f"{frontend_url}/friends?tab=requests"
        subject = f"{sender_name} sent you a friend request on WorkPilot"
        message_text = f"{sender_name} ({sender_email}) wants to connect with you on WorkPilot."

        if _is_production_env():
            return send_via_emailjs(
                getattr(settings, "FRIEND_REQ_TEMP_ID", ""),
                {
                    "to_email": receiver.email,
                    "email": receiver.email,
                    "to_name": receiver_name,
                    "name": receiver_name,
                    "sender_name": sender_name,
                    "from_name": sender_name,
                    "sender_email": sender_email,
                    "action_url": action_url,
                    "subject": subject,
                    "message": message_text,
                },
            )

        text_body = (
            f"Hi {receiver_name},\n\n"
            f"{message_text}\n\n"
            f"Review request: {action_url}\n\n"
            "The WorkPilot Team"
        )
        body_html = f"""
      <p style="margin:0 0 16px;color:#f8fafc;font-size:15px;">Hi <strong>{escape(receiver_name)}</strong>,</p>
      <p style="margin:0 0 18px;">
        <strong style="color:#f8fafc;">{escape(sender_name)}</strong>
        (<span style="color:#38bdf8;">{escape(sender_email)}</span>) sent you a friend request on WorkPilot.
      </p>
      <div style="margin:22px 0 6px;">
        <a href="{escape(action_url)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:linear-gradient(180deg,#ff7a00 0%,#ff5500 100%);color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;">
          View Friend Request
        </a>
      </div>
    """
        html_body = _render_email_shell(
            heading="New Friend Request",
            preheader=message_text,
            body_html=body_html,
            footer_note="You received this email because someone sent you a connection request on WorkPilot.",
        )

        return _send_templated_email(
            subject=subject,
            text_body=text_body,
            html_body=html_body,
            recipient_list=[receiver.email],
            raise_on_error=False,
        )
    except Exception:
        logger.exception(
            "Unexpected error sending friend request email to user %s",
            getattr(receiver, "id", None),
        )
        return False


def send_workspace_invitation_email(*, invitation, raw_token, invited_by):
    """Send a workspace invitation email containing the invitation token to join."""
    if _is_production_env():
        logger.info(
            "Skipping outbound SMTP workspace invitation email to %s in production (Render blocks SMTP ports).",
            invitation.email,
        )
        return False

    workspace_name = invitation.workspace.name
    inviter_name = invited_by.get_full_name() or invited_by.email
    role_label = invitation.get_role_display()
    expires_display = invitation.expires_at.strftime("%b %d, %Y at %H:%M UTC")
    frontend_url = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
    join_url = f"{frontend_url}/work-space"

    subject = f"You're invited to join {workspace_name} on WorkPilot"
    text_body = (
        f"Hi there,\n\n"
        f"{inviter_name} ({invited_by.email}) invited you to join the \"{workspace_name}\" workspace on WorkPilot as a {role_label}.\n\n"
        f"Your Invitation Token:\n{raw_token}\n\n"
        f"Expires: {expires_display}\n\n"
        "How to join:\n"
        f"1. Sign in or create a WorkPilot account using this email address ({invitation.email}).\n"
        f"2. Open {join_url} and click \"Join with Code\" (or \"Join Workspace\").\n"
        "3. Paste the invitation token above to enter the workspace.\n\n"
        "See you inside,\n"
        "The WorkPilot Team"
    )

    body_html = f"""
      <p style="margin:0 0 16px;">
        <strong style="color:#f8fafc;">{escape(inviter_name)}</strong>
        (<span style="color:#38bdf8;">{escape(invited_by.email)}</span>) has invited you to join the
        <strong style="color:#f8fafc;">{escape(workspace_name)}</strong> workspace on WorkPilot as a
        <strong style="color:#ff7a00;">{escape(role_label)}</strong>.
      </p>

      <div style="margin:20px 0;padding:18px;background-color:#060e20;border:1px solid rgba(255,106,0,0.45);border-radius:12px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#94a3b8;margin-bottom:8px;">
          Invitation Token / Code
        </div>
        <div style="font-family:'Courier New',Courier,monospace;font-size:15px;font-weight:700;color:#ff7a00;word-break:break-all;background-color:#0f172a;padding:12px 14px;border-radius:8px;border:1px solid #2d3449;">
          {escape(raw_token)}
        </div>
        <p style="margin:10px 0 0;font-size:12px;color:#94a3b8;">
          Valid until <strong style="color:#e2e8f0;">{escape(expires_display)}</strong> • For <span style="color:#38bdf8;">{escape(invitation.email)}</span>
        </p>
      </div>

      <p style="margin:0 0 16px;font-size:14px;">
        Sign in to WorkPilot with <strong>{escape(invitation.email)}</strong>, choose <strong>Join Workspace</strong>, and paste the token above.
      </p>

      <div style="margin:22px 0 6px;">
        <a href="{escape(join_url)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:linear-gradient(180deg,#ff7a00 0%,#ff5500 100%);color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;">
          Join Workspace
        </a>
      </div>
    """

    html_body = _render_email_shell(
        heading=f"Invitation to {workspace_name}",
        preheader=f"{inviter_name} invited you to join {workspace_name} on WorkPilot.",
        body_html=body_html,
        footer_note="If you were not expecting this workspace invitation, you can safely ignore this email.",
    )

    return _send_templated_email(
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        recipient_list=[invitation.email],
        raise_on_error=True,
    )


def send_notification_email(
    *,
    recipient,
    title,
    message,
    category="task",
    target_path="/work-space",
    cta_label="Open in WorkPilot",
    context_label="",
):
    """Send a non-blocking HTML/text email for high-priority WorkPilot notifications."""
    if not recipient or not getattr(recipient, "email", None):
        return False

    if _is_production_env():
        logger.info(
            "Skipping outbound SMTP notification email '%s' to %s in production (Render blocks SMTP ports).",
            title,
            recipient.email,
        )
        return False

    display_name = recipient.get_full_name() or recipient.email.split("@")[0]
    frontend_url = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
    clean_path = target_path if str(target_path or "").startswith("/") else f"/{target_path}"
    action_url = f"{frontend_url}{clean_path}" if target_path else f"{frontend_url}/work-space"
    category_label = str(category or "notification").replace("_", " ").upper()

    subject = f"WorkPilot Alert: {title}"
    context_line = f"\nContext: {context_label}\n" if context_label else "\n"
    text_body = (
        f"Hi {display_name},\n\n"
        f"[{category_label}] {title}\n"
        f"{message}\n"
        f"{context_line}\n"
        f"{cta_label}: {action_url}\n\n"
        "You can review your full notification feed inside WorkPilot."
    )

    context_html = (
        f'<p style="margin:0 0 12px;font-size:13px;color:#94a3b8;">'
        f'<strong style="color:#e2e8f0;">Context:</strong> {escape(context_label)}</p>'
        if context_label
        else ""
    )

    body_html = f"""
      <p style="margin:0 0 14px;color:#f8fafc;font-size:15px;">Hi <strong>{escape(display_name)}</strong>,</p>
      <div style="margin:14px 0 20px;padding:18px;background-color:#0b1326;border:1px solid #2d3449;border-radius:12px;">
        <div style="margin-bottom:8px;">
          <span style="display:inline-block;padding:3px 9px;border-radius:999px;background-color:rgba(255,106,0,0.16);border:1px solid rgba(255,106,0,0.35);color:#ff7a00;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">
            {escape(category_label)}
          </span>
        </div>
        <h2 style="margin:0 0 8px;font-size:18px;line-height:1.35;color:#f8fafc;">
          {escape(title)}
        </h2>
        <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#cbd5e1;">
          {escape(message)}
        </p>
        {context_html}
      </div>
      <div style="margin:20px 0 6px;">
        <a href="{escape(action_url)}" style="display:inline-block;padding:11px 22px;border-radius:10px;background:linear-gradient(180deg,#ff7a00 0%,#ff5500 100%);color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;">
          {escape(cta_label)}
        </a>
      </div>
    """

    html_body = _render_email_shell(
        heading=title,
        preheader=message[:140] or title,
        body_html=body_html,
        footer_note="You received this email because this WorkPilot event was marked high priority for your account.",
    )

    return _send_templated_email(
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        recipient_list=[recipient.email],
        raise_on_error=False,
    )