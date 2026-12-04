from django.urls import path

from .views import (
    ChatUnreadCountView,
    ConversationDetailView,
    ConversationListCreateView,
    ConversationMarkReadView,
    ConversationMessagesView,
)

urlpatterns = [
    path("conversations/", ConversationListCreateView.as_view(), name="chat-conversation-list-create"),
    path("conversations/<uuid:conversation_id>/", ConversationDetailView.as_view(), name="chat-conversation-detail"),
    path("conversations/<uuid:conversation_id>/messages/", ConversationMessagesView.as_view(), name="chat-message-list-create"),
    path("conversations/<uuid:conversation_id>/read/", ConversationMarkReadView.as_view(), name="chat-conversation-read"),
    path("unread-count/", ChatUnreadCountView.as_view(), name="chat-unread-count"),
]

