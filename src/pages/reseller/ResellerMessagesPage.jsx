import PortalMessagesPage from '../../components/messages/PortalMessagesPage';
import { resellerAPI } from '../../services/api';

export default function ResellerMessagesPage() {
  return (
    <PortalMessagesPage
      role="reseller"
      counterpartNameKey="buyer_name"
      counterpartAvatarKey="buyer_avatar_url"
      counterpartFallbackLabel="Buyer"
      typingLabel="Buyer is typing..."
      conversationTitle="Conversations"
      emptyConversationsText="No buyer messages yet."
      emptySelectionText="Pick a buyer conversation to start replying."
      sendPlaceholder="Type your reply..."
      sendButtonClassName="seller-btn-primary"
      headerMetaKey="buyer_email"
      headerMetaFallback="Buyer"
      autoSelectFirstConversation
      listConversations={resellerAPI.listConversations}
      getConversationMessages={resellerAPI.getConversationMessages}
      sendConversationMessage={resellerAPI.sendConversationMessage}
      updateConversationMessage={resellerAPI.updateConversationMessage}
      deleteConversationMessage={resellerAPI.deleteConversationMessage}
      uploadConversationAttachment={resellerAPI.uploadConversationAttachment}
    />
  );
}
