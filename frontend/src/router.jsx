import { lazy } from "react";
import { createBrowserRouter, Navigate, RouterProvider, useNavigate, useOutletContext, useParams } from "react-router-dom";
import App from "./App.jsx";
import RightPanel from "./components/RightPanel.jsx";

const FeedPage = lazy(() => import("./pages/FeedPage.jsx"));
const ExplorePage = lazy(() => import("./pages/ExplorePage.jsx"));
const ReelsPage = lazy(() => import("./pages/ReelsPage.jsx"));
const ProfilePage = lazy(() => import("./pages/ProfilePage.jsx"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage.jsx"));

function Home() {
  const { pageProps, feedRevision } = useOutletContext();
  const navigate = useNavigate();
  return (
    <>
      <FeedPage key={feedRevision} {...pageProps} />
      <RightPanel {...pageProps} onSeeAll={() => navigate("/explore")} />
    </>
  );
}

function Explore() {
  const { pageProps } = useOutletContext();
  return <ExplorePage {...pageProps} />;
}

function Reels() {
  const { pageProps, reelRevision } = useOutletContext();
  return <ReelsPage key={reelRevision} {...pageProps} />;
}

function Profile() {
  const { uid } = useParams();
  const { pageProps, onProfileUpdated, onProfileLoaded } = useOutletContext();
  if (!uid) return <Navigate to={`/profile/${encodeURIComponent(pageProps.currentUser.uid)}`} replace />;
  return (
    <ProfilePage key={uid} profileUid={uid} {...pageProps}
      onProfileUpdated={onProfileUpdated} onProfileLoaded={onProfileLoaded} />
  );
}

function Notifications() {
  const { pageProps } = useOutletContext();
  return <NotificationsPage {...pageProps} />;
}

const router = createBrowserRouter([
  {
    path: "/",
    Component: App,
    children: [
      { index: true, id: "home", Component: Home },
      { path: "explore", id: "explore", Component: Explore },
      { path: "reels", id: "reels", Component: Reels },
      { path: "notifications", id: "notifications", Component: Notifications },
      { path: "profile/:uid?", id: "profile", Component: Profile },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

export default function AppRouter() {
  return <RouterProvider router={router} />;
}
