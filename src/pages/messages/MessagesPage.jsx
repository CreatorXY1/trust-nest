import PortalMessagesPage from '../../components/messages/PortalMessagesPage';
import { messagesAPI } from '../../services/api';

export default function MessagesPage() {
  return (
    <PortalMessagesPage
      role="buyer"
      counterpartNameKey="seller_name"
      counterpartAvatarKey="seller_avatar_url"
      counterpartFallbackLabel="Seller"
      typingLabel="Seller is typing..."
      conversationTitle="Messages"
      emptyConversationsText="No seller messages yet."
      emptySelectionText="Select a seller conversation to start messaging."
      sendPlaceholder="Type your message..."
      showVerifiedBadge
      syncConversationWithQuery
      bootstrapConversationFromQuery
      listConversations={messagesAPI.listConversations}
      getConversationMessages={messagesAPI.getMessages}
      sendConversationMessage={messagesAPI.sendMessage}
      updateConversationMessage={messagesAPI.updateMessage}
      deleteConversationMessage={messagesAPI.deleteMessage}
      uploadConversationAttachment={messagesAPI.uploadAttachment}
      createConversation={messagesAPI.createConversation}
    />
  );
}
