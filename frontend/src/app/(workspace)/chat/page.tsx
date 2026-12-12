import ChatView from './chat-view';

// The workspace auth shell intentionally waits for the cookie session before rendering this page.
export const instant = false;

export default function ChatPage() {
  return <ChatView />;
}
