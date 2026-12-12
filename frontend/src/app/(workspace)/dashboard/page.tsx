import DashboardView from './dashboard-view';

// The workspace auth shell intentionally waits for the cookie session before rendering this page.
export const instant = false;

export default function DashboardPage() {
  return <DashboardView />;
}
