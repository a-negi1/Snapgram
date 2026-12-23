import { Suspense, useState, useEffect, useRef } from "react";
import { NavLink, Outlet, ScrollRestoration, useLocation, useMatches, useNavigate } from "react-router-dom";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "./firebase";
import { apiFetch } from "./api";
import { getSocket, disconnectSocket } from "./socket";
import "./App.css";
import "./design.css";
import Brand from "./components/Brand.jsx";

import { HomeIcon, SearchIcon, PlusIcon, HeartIcon, LogoutIcon, MoonIcon, SunIcon, ReelIcon } from "./components/Icons.jsx";
import Avatar from "./components/Avatar.jsx";
import NewPostModal from "./components/NewPostModal.jsx";
import NewReelModal from "./components/NewReelModal.jsx";
import { ToastPortal } from "./hooks/useToast";

import AuthPage from "./pages/AuthPage.jsx";
import ChatbotCard from "./components/ChatbotCard.jsx";
import ContextRecoveryModal from "./components/ContextRecoveryModal.jsx";
import { ContextRecoveryContext } from "./contextRecovery";
import { ContextIcon } from "./components/Icons.jsx";

export default function App() {
  const [authUser, setAuthUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [signingUp, setSigningUp] = useState(false);
  
  const [currentUserProfile, setCurrentUserProfile] = useState();
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem("theme") === "dark");

  useEffect(() => {
    document.body.classList.toggle("dark", darkMode);
    localStorage.setItem("theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  useEffect(() => {
    return onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthLoading(false);
      if (!user) { disconnectSocket(); setCurrentUserProfile(undefined); }
    });
  }, []);

  useEffect(() => {
   
    if (!authUser || signingUp) return;
    let active = true;
    apiFetch("/api/users/me")
      .then((profile) => {
        if (!active) return;
        if (profile && profile.uid) setCurrentUserProfile(profile);
        else setCurrentUserProfile(null);
      })
      .catch(async (err) => {
        if (!active) return;
        if (err.status !== 404) { setCurrentUserProfile(null); return; }
        try {
          const profile = await apiFetch("/api/users/me", {
            method: "POST",
            body: JSON.stringify({
              username: (authUser.displayName || authUser.email?.split("@")[0] || authUser.uid.slice(0, 8))
                .toLowerCase()
                .replace(/\s+/g, "_"),
              displayName: authUser.displayName || "",
              photoURL: authUser.photoURL || "",
            }),
          });

          if (!active) return;
          if (profile && profile.uid) setCurrentUserProfile(profile);
          else setCurrentUserProfile(null);
        } catch {
          if (active) setCurrentUserProfile(null);
        }
      });
    return () => { active = false; };
  }, [authUser, profileAttempt, signingUp]);

  function retryProfile() {
    setCurrentUserProfile(undefined);
    setProfileAttempt((n) => n + 1);
  }

  if (authLoading) return <div className="app-loading" role="status"><Brand /><span>Finding your world...</span></div>;
  if (!authUser || signingUp) {
    return <AuthPage onAuth={setAuthUser} onProfileLoaded={setCurrentUserProfile} onSigningUp={setSigningUp} />;
  }

  return (
    <SignedInApp key={authUser.uid} authUser={authUser} currentUserProfile={currentUserProfile}
      onProfileUpdated={setCurrentUserProfile} onRetryProfile={retryProfile} darkMode={darkMode} setDarkMode={setDarkMode} />
  );
}

function SignedInApp({ authUser, currentUserProfile, onProfileUpdated, onRetryProfile, darkMode, setDarkMode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { id: page } = useMatches().at(-1);
  const isReelsPage = page === "reels";
  const isNotificationsPage = page === "notifications";
  const [showNewPost, setShowNewPost] = useState(false);
  const [showNewReel, setShowNewReel] = useState(false);
  const [feedRevision, setFeedRevision] = useState(0);
  const [reelRevision, setReelRevision] = useState(0);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [toastNotif, setToastNotif] = useState(null);
  const toastTimer = useRef(null);
  const [chatbotOpen, setChatbotOpen] = useState(false);
  const [contextTarget, setContextTarget] = useState(null);
  const [isMobileScreen, setIsMobileScreen] = useState(() => window.innerWidth <= 768);
  const [activePost, setActivePost] = useState(null);
  const [viewingProfile, setViewingProfile] = useState(null);

 
  const [previousPath, setPreviousPath] = useState(pathname);
  if (previousPath !== pathname) {
    setPreviousPath(pathname);
    setActivePost(null);
    setViewingProfile(null);
    setShowNewPost(false);
    setShowNewReel(false);
    if (isNotificationsPage) {
      setUnreadNotifs(0);
      setToastNotif(null);
    }
  }

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    const handler = (e) => setIsMobileScreen(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    if (isNotificationsPage) return;

    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }

    let active = true;
    let sock;

    apiFetch("/api/notifications/unread-count")
      .then((d) => { if (active) setUnreadNotifs(d.count || 0); })
      .catch(() => { });

    function onNotification(notif) {

      setUnreadNotifs((n) => n + 1);


      setToastNotif(notif);
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToastNotif(null), 4500);

      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.15);
        gain.gain.setValueAtTime(0.25, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.4);
      } catch { /* Audio can be unavailable. */ }

      if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
        const title = notif.type === "like"
          ? `${notif.fromUsername} liked your post`
          : notif.type === "comment"
            ? `${notif.fromUsername} commented: "${notif.commentText || ""}"`
            : `${notif.fromUsername} started following you`;

        const n = new Notification("Snapgram", {
          body: title,
          icon: notif.fromPhotoURL || "/favicon.ico",
          image: notif.postImageURL || undefined,
          tag: notif._id || "snapgram-notif",
        });
        n.onclick = () => { window.focus(); };
      }
    }

    getSocket().then((s) => {
      if (!active) return;
      sock = s;
      sock.on("notification", onNotification);
    });

    return () => {
      active = false;
      sock?.off("notification", onNotification);
      clearTimeout(toastTimer.current);
    };
  }, [isNotificationsPage]);

  function buildPageContext() {
    const pageNames = {
      home: "Home Feed (posts from followed users + stories)",
      explore: "Explore page (trending posts grid + user search)",
      reels: "Reels page (vertical short-video feed)",
      profile: viewingProfile
        ? `Profile page of @${viewingProfile.username}${viewingProfile.displayName ? ` (${viewingProfile.displayName})` : ""}${viewingProfile.bio ? ` — bio: ${viewingProfile.bio}` : ""}`
        : "Profile page",
      notifications: "Notifications page (likes, comments, new followers)",
    };
    let ctx = `The user is currently on the ${pageNames[page] || page}.`;
    if (activePost) {
      ctx += `\nThey have a post in focus — posted by @${activePost.username || "unknown"}`;
      if (activePost.caption) ctx += `, caption: "${activePost.caption}"`;
      if (activePost.likeCount !== undefined) ctx += `, likes: ${activePost.likeCount}`;
      if (activePost.commentCount !== undefined) ctx += `, comments: ${activePost.commentCount}`;
    }
    return ctx;
  }

  function goToProfile(uid) {
    if (uid) navigate(`/profile/${encodeURIComponent(uid)}`);
  }

  function onFollowingChange(uid, following) {
    onProfileUpdated((profile) => {
      if (profile?.uid !== authUser.uid) return profile;
      const ids = new Set(profile.following);
      if (following) ids.add(uid);
      else ids.delete(uid);
      return { ...profile, following: [...ids] };
    });
  }

  const pageProps = {
    currentUser: authUser,
    currentUserProfile,
    onProfileClick: goToProfile,
    onFollowingChange,
    onRetryProfile,
    onActivePostChange: setActivePost,
  };
  const pageContext = buildPageContext();

  function navigation(mobile) {
    return (
      <nav className={mobile ? "bottom-nav" : "sidebar"} aria-label="Main navigation">
        {!mobile && <div className="sidebar-logo"><Brand /></div>}
        <NavLink aria-label="Home" className="nav-item" to="/" end>
          <HomeIcon filled={page === "home"} />{!mobile && <span>Home</span>}
        </NavLink>
        <NavLink aria-label="Explore" className="nav-item" to="/explore">
          <SearchIcon filled={page === "explore"} />{!mobile && <span>Explore</span>}
        </NavLink>
        <NavLink aria-label="Reels" className="nav-item" to="/reels">
          <ReelIcon filled={isReelsPage} />{!mobile && <span>Reels</span>}
        </NavLink>
        <button aria-label="Create post" className="nav-item" onClick={() => setShowNewPost(true)}>
          <PlusIcon />{!mobile && <span>Create</span>}
        </button>
        {!mobile && isReelsPage && (
          <button className="nav-item" onClick={() => setShowNewReel(true)} style={{ color: "var(--blue)" }}>
            <ReelIcon /><span>New Reel</span>
          </button>
        )}
        <NavLink aria-label="Notifications" className="nav-item" to="/notifications" style={{ position: "relative" }}>
          <HeartIcon filled={isNotificationsPage} />
          {!mobile && <span>Notifications</span>}
          {unreadNotifs > 0 && <span className={mobile ? "notif-badge" : "notif-badge sidebar-notif-badge"}>{unreadNotifs > 9 ? "9+" : unreadNotifs}</span>}
        </NavLink>
        {!mobile && <div className="nav-spacer" />}
        {!mobile && <button className="nav-item" onClick={() => setContextTarget({})} aria-label="Explain Context">
          <ContextIcon /><span>Explain Context</span>
        </button>}
        <NavLink aria-label="Profile" className="nav-item" to={`/profile/${encodeURIComponent(authUser.uid)}`} caseSensitive end>
          <Avatar src={currentUserProfile?.photoURL} name={currentUserProfile?.username || "Me"} size={26} />
          {!mobile && <span>Profile</span>}
        </NavLink>
        {!mobile && (
          <>
            <button className="nav-item" onClick={() => setDarkMode(!darkMode)}>
              {darkMode ? <><SunIcon /><span>Light Mode</span></> : <><MoonIcon /><span>Dark Mode</span></>}
            </button>
            <button className="nav-item" onClick={() => signOut(auth)}>
              <LogoutIcon /><span>Log out</span>
            </button>
          </>
        )}
      </nav>
    );
  }

  return (
    <ContextRecoveryContext.Provider value={setContextTarget}>
    <div className="app-layout">
      <ScrollRestoration />
      {navigation(true)}
      {navigation(false)}
      <div className="mobile-header">
        <div className="mobile-header-logo"><Brand /></div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button aria-label="Explain Context" title="Explain Context" className="mobile-logout-btn" onClick={() => setContextTarget({})}>
            <ContextIcon />
          </button>
          {isReelsPage && (
            <button className="mobile-logout-btn" onClick={() => setShowNewReel(true)} title="New Reel">
              <ReelIcon />
            </button>
          )}
          <button aria-label={darkMode ? "Use light mode" : "Use dark mode"} className="mobile-logout-btn" onClick={() => setDarkMode(!darkMode)}>
            {darkMode ? <SunIcon /> : <MoonIcon />}
          </button>
          <button aria-label="Log out" className="mobile-logout-btn" onClick={() => signOut(auth)}>
            <LogoutIcon />
          </button>
        </div>
      </div>


      {!isMobileScreen ? (
        <div className="chatbot-pill-fixed-wrapper">
          <button
            className="chatbot-pill"
            onClick={() => setChatbotOpen((o) => !o)}
            aria-label="Open Snap AI chatbot"
          >
            <span className="chatbot-pill-icon">✨</span>
            Ask Snap AI
          </button>
          <ChatbotCard
            open={chatbotOpen}
            onClose={() => setChatbotOpen(false)}
            isMobile={false}
            activePost={activePost}
            page={page}
            pageContext={pageContext}
          />
        </div>
      ) : (
        <>
          <button
            className="chatbot-fab"
            onClick={() => setChatbotOpen((o) => !o)}
            aria-label="Open Snap AI chatbot"
            title="Ask Snap AI"
          >
            ✨
          </button>
          <ChatbotCard
            open={chatbotOpen}
            onClose={() => setChatbotOpen(false)}
            isMobile={true}
            activePost={activePost}
            page={page}
            pageContext={pageContext}
          />
        </>
      )}

      <div className={`main-content ${isReelsPage ? "main-content--reels" : ""}`}>
        <Suspense fallback={<div className="loading-spinner" role="status">Loading...</div>}>
          <Outlet context={{ pageProps, feedRevision, reelRevision, onProfileUpdated, onProfileLoaded: setViewingProfile }} />
        </Suspense>
      </div>

      {toastNotif && (
        <div className="notif-toast" onClick={() => { navigate("/notifications"); }}>
          <div className="notif-toast-avatar">
            {toastNotif.fromPhotoURL
              ? <img src={toastNotif.fromPhotoURL} alt="" />
              : <span>{(toastNotif.fromUsername || "?")[0].toUpperCase()}</span>
            }
          </div>
          <div className="notif-toast-body">
            <div className="notif-toast-title">Snapgram</div>
            <div className="notif-toast-msg">
              <strong>{toastNotif.fromUsername}</strong>
              {" "}
              {toastNotif.type === "like"
                ? "liked your post"
                : toastNotif.type === "comment"
                  ? `commented: "${toastNotif.commentText || ""}"`
                  : "started following you"}
            </div>
          </div>
          <button className="notif-toast-close" onClick={(e) => { e.stopPropagation(); setToastNotif(null); }}>✕</button>
        </div>
      )}

      {showNewPost && (
        <NewPostModal
          currentUser={authUser}
          currentUserProfile={currentUserProfile}
          onClose={() => setShowNewPost(false)}
          onPosted={() => { setShowNewPost(false); setFeedRevision(v => v + 1); navigate("/", { replace: page === "home" }); }}
        />
      )}

      {showNewReel && (
        <NewReelModal
          currentUser={authUser}
          currentUserProfile={currentUserProfile}
          onClose={() => setShowNewReel(false)}
          onPosted={() => { setShowNewReel(false); setReelRevision(v => v + 1); navigate("/reels", { replace: isReelsPage }); }}
        />
      )}

      <ToastPortal />
      {contextTarget && <ContextRecoveryModal target={contextTarget} onClose={() => setContextTarget(null)} />}
    </div>
    </ContextRecoveryContext.Provider>
  );
}
