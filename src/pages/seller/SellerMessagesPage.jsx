import PortalMessagesPage from '../../components/messages/PortalMessagesPage';
import { sellerAPI } from '../../services/api';

export default function SellerMessagesPage() {
  return (
    <PortalMessagesPage
      role="seller"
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
      listConversations={sellerAPI.listConversations}
      getConversationMessages={sellerAPI.getConversationMessages}
      sendConversationMessage={sellerAPI.sendConversationMessage}
      updateConversationMessage={sellerAPI.updateConversationMessage}
      deleteConversationMessage={sellerAPI.deleteConversationMessage}
      uploadConversationAttachment={sellerAPI.uploadConversationAttachment}
    />
  );
}
