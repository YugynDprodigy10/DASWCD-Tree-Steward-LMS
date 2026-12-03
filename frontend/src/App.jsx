import { useCallback, useEffect, useRef, useState } from "react";
import Modal from "./components/Modal";
import BlockEditor from "./components/BlockEditor";
import LessonEditor from "./components/LessonEditor";
import QuizWorkspace from "./quiz/QuizWorkspace";
import QuizCard from "./quiz/QuizCard.jsx";
import { useModuleQuizzes } from "./quiz/useModuleQuizzes";
import QuizRunner from "./quiz/QuizRunner";
import { initialBlocks } from "./data/course";
import { useCourseModules } from "./course/useCourseModules.js";
import "./App.css";
import ThemeToggle from "./components/ThemeToggle.jsx";
import ApiStatus from "./components/ApiStatus";
import AdminWorkspace from "./components/AdminWorkspace";
import { useMaterials } from "./materials/useMaterials.js";
import LessonContent from "./components/LessonContent.jsx";
import { plainTextHtml } from "./materials/content.js";
import { useRoute } from "./navigation/useRoute.js";
import { navigateRoute } from "./navigation/route.js";
import Gradebook from "./gradebook/Gradebook.jsx";
import StudentRoster from "./gradebook/StudentRoster.jsx";
import CourseNotOpen from "./course/CourseNotOpen.jsx";
import { courseNotOpen, showCourseNotOpen } from "./course/notOpen.js";
import { useAnnouncements } from "./announcements/useAnnouncements.js";
import StudentAnalytics from "./activity/StudentAnalytics.jsx";
import { useStudentActivity } from "./activity/useStudentActivity.js";
import { useCompletions } from "./course/useCompletions.js";
import { movePage } from "./course/pages.js";
import { lessonParts, splitByCompletion, swapOrders } from "./course/completion.js";
import { readOnlyNotice } from "./course/assignment.js";

function restoredDemoRole() {
  try {
    const saved = JSON.parse(sessionStorage.getItem("steward-demo-view"));
    return saved?.expires > Date.now() &&
      ["student", "instructor", "admin"].includes(saved.role)
      ? saved.role
      : null;
  } catch {
    return null;
  }
}

function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 40 40" aria-hidden="true" fill="none">
        <path
          d="M20 35V18M20 26L12 20M20 22L28 16M10 23C2 18 8 10 13 11C13 2 26 2 27 10C37 9 39 23 29 25"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
        />
      </svg>
      <span>
        steward<span className="brand-light">tree</span>
        <small>ROOTED IN LEARNING</small>
      </span>
    </div>
  );
}

function Login({ onTestLogin, testLoginEnabled, auth0, message, isResolving, onDemo, sessionMessage }) {
  const [loginError, setLoginError] = useState("");
  const [testLoginError, setTestLoginError] = useState("");
  const [testLoginAccount, setTestLoginAccount] = useState("");

  async function signIn() {
    setLoginError("");
    try {
      await auth0.login();
    } catch (error) {
      setLoginError(error.message || "Unable to start sign-in.");
    }
  }

  async function signOut() {
    try {
      await auth0.logout();
    } catch (error) {
      setLoginError(error.message || "Unable to sign out.");
    }
  }

  async function signInAsTestAccount(account) {
    setTestLoginError("");
    setTestLoginAccount(account);
    try {
      await onTestLogin(account);
    } catch (error) {
      setTestLoginError(error.message || "Unable to sign in to the local test account.");
    } finally {
      setTestLoginAccount("");
    }
  }

  return (
    <div className="login-page">
      <a className="skip-link" href="#login-main">
        Skip to sign in
      </a>
      <header>
        <Brand />
        <div className="login-header-actions">
          <span className="subtle">Tree Steward Program</span>
          <ThemeToggle />
        </div>
      </header>
      <main className="login-grid">
        <section className="login-story">
          <h1>Tree Steward Certification</h1>
          <p>
            A simple space to learn, share, and grow your knowledge of desert
            tree stewardship.
          </p>
          <div className="tree-art" aria-hidden="true">
            <div className="sun" />
            <div className="canopy c1" />
            <div className="canopy c2" />
            <div className="canopy c3" />
            <div className="trunk" />
            <div className="ground" />
          </div>
        </section>
        <section className="login-card" id="login-main" tabIndex={-1}>
          <span className="eyebrow">YOUR LEARNING SPACE</span>
          <h2>Welcome back.</h2>

          
          {sessionMessage && (
            <p role="status" className="notice">
              {sessionMessage}
            </p>
          )}

          <p className="muted">Sign in securely to continue your stewardship journey.</p>
          {auth0?.configured ? (
          
            <button
              className="primary full"
              type="button"
              onClick={signIn}
              disabled={auth0.isLoading || isResolving || auth0.isAuthenticated}
            >
              {auth0.isLoading || isResolving ? "Checking sign-in…" : "Continue with Auth0"}{" "}
              <span aria-hidden="true">→</span>
            </button>
          ) : (
            <p className="notice" role="status">
              Auth0 is not configured. Add the frontend settings described in the README to enable sign-in.
            </p>
          )}
          {(loginError || testLoginError || message || auth0?.error) && (
            <p className="notice" role="alert">
              {loginError || testLoginError || message || auth0.error}
            </p>
          )}
          {auth0?.isAuthenticated && (
            <button className="text-button" onClick={signOut}>Sign out of Auth0</button>
          )}
          {testLoginEnabled && (
            <div className="demo-section">
              <span className="demo-label">LOCAL TEST ACCOUNTS</span>
              <p>These buttons use the seeded LMS accounts and are available only in local development.</p>
              <div className="demo-buttons">
                {[
                  ["student", "Test student"],
                  ["instructor", "Test instructor"],
                  ["administrator", "Test administrator"],
                ].map(([account, label]) => (
                  <button
                    className="secondary"
                    key={account}
                    disabled={Boolean(testLoginAccount) || isResolving}
                    onClick={() => signInAsTestAccount(account)}
                  >
                    {testLoginAccount === account ? "Signing in…" : label}
                  </button>
                ))}
              </div>
            </div>
          )}
            <div className="demo-section">
            <span className="demo-label">EXPLORE THE PROTOTYPE</span>
            <p>Demo views use sample data saved only in this browser.</p>
            <div className="demo-buttons">
              <button className="secondary" onClick={() => onDemo("student")}>Student demo</button>
              <button className="secondary" onClick={() => onDemo("instructor")}>Instructor demo</button>
              <button className="secondary" onClick={() => onDemo("admin")}>Administrator demo</button>
            </div>
          </div>
        </section>
      </main>
      <footer className="login-footer">
        Steward Tree · Learning for a thriving desert landscape.
        <ApiStatus />
      </footer>
    </div>
  );
}



export default function App({ auth0 = null, testLoginEnabled = false }) {
  return <CourseApp auth0={auth0} testLoginEnabled={testLoginEnabled} />;
}



function CourseApp({ auth0, testLoginEnabled }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(restoredDemoRole);
  // An administrator can open the course with instructor tools on every
  // module, then return to the admin workspace.
  const [adminInCourse, setAdminInCourse] = useState(false);
  const [sessionMessage, setSessionMessage] = useState("");
  const {
    modules,
    ready: modulesReady,
    error: modulesError,
    reload: reloadModules,
  } = useCourseModules(user);
  // A signed-in person with no modules to open (none released, none assigned,
  // or the list failed to load) sees a clear message instead of an empty page.
  const notOpen = courseNotOpen({ signedIn: Boolean(user), ready: modulesReady, moduleCount: modules.length });
  // instructors start in the first module they teach; everyone else in the first module
  const startingModule = role !== "instructor" || user?.roles?.includes("administrator")
    ? undefined
    : user ? modules.find((item) => item.assigned)?.id : 2;
  const route = useRoute(modulesReady ? modules : "pending", startingModule);
  const { moduleId } = route;
  const preview = role === "instructor" && route.preview;
  const page =
    role === "student" && !["Home", "My progress", "Completed"].includes(route.page)
      ? "Home"
      : route.page;
  const notOpenScreen = showCourseNotOpen({ notOpen, page, error: modulesError });
  const setModuleId = (moduleId) =>
    navigateRoute({ moduleId, page: "Home", quizId: null, builderId: null });
  const setPreview = (preview) => navigateRoute({ preview, page: "Home" });
  const [authMessage, setAuthMessage] = useState("");
  const [blocks, setBlocks] = useState(initialBlocks);
  const [editor, setEditor] = useState(null);
  const [detail, setDetail] = useState(null);
  // new positions from Move up/down, by page id, until the lists reload with them
  const [orderChanges, setOrderChanges] = useState({ moduleId: null, orders: {} });
  const [pendingItem, setPendingItem] = useState(null);
  const [message, setMessage] = useState("");
  const quizToOpen = route.builderId;
  const setQuizToOpen = (builderId) => navigateRoute({ builderId }, true);
  useEffect(() => {
    const expire = () => {
      setUser(null);
      setRole(null);
      setAdminInCourse(false);
      sessionStorage.removeItem("steward-demo-view");
      setSessionMessage(
        "Your session ended. Sign in again to continue where you left off.",
      );
    };
    window.addEventListener("session-expired", expire);
    return () => window.removeEventListener("session-expired", expire);
  }, []);
  useEffect(() => {
    const closeOverlays = () => { setEditor(null); setDetail(null); };
    window.addEventListener('popstate', closeOverlays);
    window.addEventListener('app-navigation', closeOverlays);
    return () => {
      window.removeEventListener('popstate', closeOverlays);
      window.removeEventListener('app-navigation', closeOverlays);
    };
  }, []);
  const heading = useRef(null);
  // set when the next message should take keyboard focus (see setItemCompleted)
  const focusNextMessage = useRef(false);
  const isAuthenticated = auth0?.isAuthenticated;
  const authSubject = auth0?.profile?.sub;
  const getAccessTokenSilently = auth0?.getAccessTokenSilently;
  const isResolvingAccount = Boolean(isAuthenticated && !user && !authMessage);
  const materials = useMaterials(user, moduleId, Boolean(role));
  const announcements = useAnnouncements(user, moduleId, Boolean(role));
  const isInstructor = role === "instructor" && !preview;
  // Signed-in administrators may manage every module (the API allows it).
  const managesEveryModule = Boolean(user?.roles?.includes("administrator"));
  const { quizzes: moduleQuizzes, error: quizError } = useModuleQuizzes(
    user,
    moduleId,
    isInstructor,
    Boolean(role) && (page === "Home" || page === "Completed") && !route.quizId,
  );
  useStudentActivity({
    user,
    role,
    preview,
    // only modules this person can open; with none open (or the list still
    // loading) there is nothing to record against
    moduleId: modules.some((item) => item.id === moduleId) ? moduleId : null,
    page,
    quizId: route.quizId,
    detail,
  });
  const moduleIndex = modules.findIndex((item) => item.id === moduleId);
  const currentModule = modules[moduleIndex] ?? modules[0];
  // Signed-in instructors edit the modules they're assigned to (the API checks
  // this too); the demo keeps its sample Week 2 module.
  const canEdit = isInstructor &&
    (user ? managesEveryModule || Boolean(currentModule?.assigned) : moduleId === 2);
  // quizzes follow the same rule as other content: only modules this instructor
  // teaches (or any module, for admins)
  const canEditQuiz = canEdit;
  const readOnly = readOnlyNotice(modules, { demo: !user });
  const previousModule = moduleIndex > 0 ? modules[moduleIndex - 1] : null;
  const nextModule =
    moduleIndex >= 0 && moduleIndex < modules.length - 1
      ? modules[moduleIndex + 1]
      : null;
  // If an admin hid the module in the address bar, open the first visible one.
  const firstVisibleModuleId = modules[0]?.id;
  useEffect(() => {
    if (modulesReady && moduleIndex === -1 && firstVisibleModuleId) {
      navigateRoute({
        moduleId: firstVisibleModuleId,
        page: "Home",
        quizId: null,
        builderId: null,
      });
    }
  }, [modulesReady, moduleIndex, firstVisibleModuleId]);
  const materialIds = new Set(materials.items.map((item) => item.id));
  const shownBlocks = [
    // the sample cards are only for the demo; signed-in users see what's in the database
    ...(user ? [] : blocks.filter((item) => !materialIds.has(item.id))),
    ...announcements.items,
    ...materials.items,
  ].filter(
    (item) =>
      item.type !== "Quiz" &&
      item.type !== "Final exam" &&
      item.moduleId === moduleId &&
      (isInstructor || item.published),
  );
  // Content cards and quizzes share one list, sorted by their position in the
  // module (modulePageOrder in the database). Sample cards have no position yet,
  // so they come first.
  const changedOrders = orderChanges.moduleId === moduleId ? orderChanges.orders : {};
  const moduleItems = [
    ...shownBlocks.map((block, index) => ({
      key: `block-${block.id}`,
      block,
      order: changedOrders[block.id] ?? block.order ?? 0,
      index,
    })),
    ...moduleQuizzes.map((quiz, index) => ({
      key: `quiz-${quiz.id}`,
      quiz,
      order: changedOrders[quiz.id] ?? quiz.order ?? 0,
      index: shownBlocks.length + index,
    })),
  ].sort((a, b) => a.order - b.order || a.index - b.index);
  // Students tick off lessons and announcements (a quiz counts once taken);
  // finished items move from Home to the Completed page.
  const tracksCompletion = role === "student";
  const completions = useCompletions(user, moduleId, tracksCompletion);
  const { todo: itemsToDo, done: itemsDone } = tracksCompletion
    ? splitByCompletion(moduleItems, completions.ids)
    : { todo: moduleItems, done: [] };
  const canReorder = canEdit && Boolean(user);

  async function moveItem(list, index, direction) {
    const orders = swapOrders(list, index, direction);
    if (!orders) return;
    const item = list[index];
    const title = item.quiz ? item.quiz.title : item.block.title;
    setPendingItem(item.key);
    try {
      await movePage(user, item.quiz ? item.quiz.id : item.block.id, direction);
      setOrderChanges((current) => ({
        moduleId,
        orders: { ...(current.moduleId === moduleId ? current.orders : {}), ...orders },
      }));
      setMessage(`Moved “${title}” ${direction}.`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setPendingItem(null);
    }
  }

  async function setItemCompleted(block, completed) {
    setPendingItem(`block-${block.id}`);
    try {
      await completions.setCompleted(block.id, completed);
      // the card (and the button that was focused) leaves this list, so move
      // focus to the confirmation instead of dropping it to the top of the page
      focusNextMessage.current = true;
      setMessage(
        completed
          ? `Marked “${block.title}” as complete. Find it under Completed.`
          : `Marked “${block.title}” as not complete. It's back on Home.`,
      );
    } catch (error) {
      setMessage(error.message);
    } finally {
      setPendingItem(null);
    }
  }
  useEffect(() => {
    // after moving to another page, focus its heading so screen readers announce
    // it. Not while someone is choosing a module in the module list: arrow keys
    // change the module one step at a time, and moving focus would stop them
    // after the first step.
    if (role && document.activeElement?.id !== "module-select") {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [role, page, moduleId, preview]);
  function navigate(value) {
    navigateRoute({
      page: value,
      quizId: null,
      builderId: value === "Quizzes" ? route.builderId : null,
    });
    setMessage("");
  }
  const enterView = useCallback((value) => {
    setRole(value);
    sessionStorage.setItem(
      "steward-demo-view",
      JSON.stringify({ role: value, expires: Date.now() + 2 * 60 * 60 * 1000 }),
    );
    setMessage("");
  }, []);
  const enterLogin = useCallback((nextUser) => {
    const nextRole = nextUser.roles.includes("teacher")
      ? "instructor"
      : nextUser.roles.includes("student")
        ? "student"
        : "administrator";
    setUser(nextUser);
    sessionStorage.removeItem("steward-demo-view");
    setRole(nextRole);
    setMessage("");
  }, []);

  const enterTestAccount = useCallback(async (account) => {
    const response = await fetch("/api/auth/test-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.user || !result.accessToken) {
      throw new Error(result?.error || "Unable to sign in to the local test account.");
    }
    enterLogin({
      ...result.user,
      isLocalTestLogin: true,
      localTestAccessToken: result.accessToken,
      getAccessTokenSilently: async () => result.accessToken,
    });
  }, [enterLogin]);

  useEffect(() => {
    if (!isAuthenticated || !authSubject || !getAccessTokenSilently) return undefined;
    let active = true;
    (async () => {
      try {
        const token = await getAccessTokenSilently();
        const response = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.user) {
          throw new Error(result?.error || "Unable to load your LMS account.");
        }
        if (!Array.isArray(result.user.roles) || result.user.roles.length === 0) {
          throw new Error("This LMS account has no assigned role.");
        }
        if (active) {
          enterLogin({
            ...result.user,
            getAccessTokenSilently,
          });
        }
      } catch (error) {
        if (active) setAuthMessage(error.message || "Unable to load your LMS account.");
      }
    })();
    return () => { active = false; };
  }, [isAuthenticated, authSubject, getAccessTokenSilently, enterLogin]);

  function openCourseAsInstructor() {
    setAdminInCourse(true);
    setRole("instructor");
    navigateRoute({ page: "Home", quizId: null, builderId: null, preview: false });
    setMessage("");
  }

  function backToAdmin() {
    setAdminInCourse(false);
    setRole(user ? "administrator" : "admin");
    navigateRoute({ page: "Home", quizId: null, builderId: null, preview: false });
    setMessage("");
  }

  function leaveDemo() {
    setAdminInCourse(false);
    setUser(null);
    sessionStorage.removeItem("steward-demo-view");
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith("quiz-draft:")) sessionStorage.removeItem(key);
    }
    navigateRoute(
      { page: "Home", quizId: null, builderId: null, preview: false },
      true,
    );
    setRole(null);
    setEditor(null);
    setDetail(null);
    setBlocks(initialBlocks);
    setMessage("");
    setAuthMessage("");
    if (auth0?.isAuthenticated) {
      auth0.logout().catch((error) => {
        setAuthMessage(error.message || "Unable to sign out.");
      });
    }
  }
  async function deleteAnnouncement(block) {
    if (!canEdit) throw new Error("You cannot edit this module.");
    if (user) {
      await announcements.remove(block.id);
    } else {
      setBlocks((previous) => previous.filter((item) => item.id !== block.id));
    }
    setEditor(null);
    setMessage(`Deleted the announcement “${block.title}”.`);
  }

  async function deleteLesson(block) {
    if (!canEdit) throw new Error("You cannot edit this module.");
    await materials.remove(block.id);
    navigateRoute({ page: "Home", quizId: null, builderId: null });
    setEditor(null);
    setMessage(`Deleted the lesson “${block.title}”.`);
  }

  async function saveBlock(values, file, onProgress) {
    if (!canEdit) throw new Error("You cannot edit this module.");
    if (values.type === "Learning material") {
      await materials.save(values, file, onProgress);
      navigateRoute({ page: "Home", quizId: null, builderId: null });
      setEditor(null);
      setMessage(
        !values.published
          ? `Saved “${values.title}” as a draft. Students can't see it yet.`
          : values.id && editor?.block?.published
            ? `Saved your changes to “${values.title}”.`
            : `Published “${values.title}” to students.`,
      );
      return;
    }
    if (values.type === "Announcement" && user) {
      await announcements.save(values);
      // like lessons, go to the module so the new or changed card is in view
      navigateRoute({ page: "Home", quizId: null, builderId: null });
      setEditor(null);
      setMessage(
        values.published
          ? `Published “${values.title}” to students.`
          : `Saved “${values.title}” as a draft. Students can't see it yet.`,
      );
      return;
    }
    setBlocks((previous) =>
      editor.block?.id
        ? previous.map((item) =>
            item.id === editor.block.id
              ? {
                  ...item,
                  ...values,
                  detail: item.type === values.type ? item.detail : undefined,
                }
              : item,
          )
        : [...previous, { ...values, id: crypto.randomUUID(), moduleId }],
    );
    navigateRoute({ page: "Home", quizId: null, builderId: null });
    setEditor(null);
    setMessage("Content block saved for this demo session.");
  }


  if (!role) return (
  <Login
    onTestLogin={enterTestAccount}
    testLoginEnabled={testLoginEnabled}
    auth0={auth0}
    message={authMessage}
    isResolving={isResolvingAccount}
    onDemo={enterView}
    sessionMessage={
      sessionMessage ||
      (route.quizId
        ? "Sign in to open this quiz. Existing quiz drafts remain in this tab."
        : "")
    }
    />
  );
  if (route.quizId && role !== "admin" && role !== "administrator")
    return (
      <QuizRunner
        key={`${route.quizId}-${user?.id || role}-${route.preview}`}
        quizId={route.quizId}
        user={user}
        preview={role === "instructor"}
        onBack={() =>
          navigateRoute({ quizId: null, page: "Home", preview: false })
        }
      />
    );
  if (role === "admin" || role === "administrator")
    return (
      <AdminWorkspace
        brand={<Brand />}
        user={user}
        onExit={leaveDemo}
        onOpenCourse={openCourseAsInstructor}
      />
    );
  


// One item in a module list (Home or Completed), with the actions that fit:
  // instructors move it up or down, students mark it complete or not.
  function renderModuleItem(item, index, list, place) {
    const { key, block, quiz } = item;
    const title = quiz ? quiz.title : block.title;
    const busy = pendingItem === key;
    const studentActions = tracksCompletion && !preview;
    const actions = canReorder || studentActions ? (
      <div className="card-actions">
        {canReorder && (
          <>
            <button className="text-button" disabled={busy || index === 0} onClick={() => moveItem(list, index, "up")} aria-label={`Move up: ${title}`}>
              ↑ Move up
            </button>
            <button className="text-button" disabled={busy || index === list.length - 1} onClick={() => moveItem(list, index, "down")} aria-label={`Move down: ${title}`}>
              ↓ Move down
            </button>
          </>
        )}
        {studentActions && quiz && place === "done" && <span>Completed by taking the quiz</span>}
        {studentActions && block && (
          <button
            className={place === "done" ? "text-button" : "secondary"}
            disabled={busy}
            onClick={() => setItemCompleted(block, place !== "done")}
            aria-label={place === "done" ? `Mark as not complete: ${title}` : `Mark complete: ${title}`}
          >
            {place === "done" ? "Mark as not complete" : "✓ Mark complete"}
          </button>
        )}
      </div>
    ) : null;
    const card = quiz ? (
        <QuizCard
          key={key}
          quiz={quiz}
          instructor={isInstructor}
          actions={actions}
          user={user}
          preview={preview}
          onOpen={(item) => {
            if (isInstructor)
              navigateRoute({
                builderId: item.id,
                page: "Quizzes",
              });
            else navigateRoute({ quizId: item.id });
          }}
        />
      ) : (
        <article
          key={block.id}
          className={`content-card ${block.type.toLowerCase().replaceAll(" ", "-")}`}
        >
          <div className="card-top">
            <span
              className={`type-tag ${block.type.toLowerCase().replaceAll(" ", "-")}`}
            >
              {block.type}
            </span>
            {!block.published && (
              <span className="draft-tag">
                Draft · Hidden from students
              </span>
            )}
            {actions}
            {canEdit && (
              <button
                className="text-button edit-button"
                onClick={() => setEditor({ block })}
                aria-label={`Edit ${block.title}`}
              >
                Edit
              </button>
            )}
          </div>
          <h2>
            <button
              className="card-title"
              onClick={() => setDetail(block)}
            >
              {block.title}
            </button>
          </h2>
          <p>{block.description}</p>
          <div className="card-footer">
            <span>
              {block.type === "Announcement"
                ? "Course update"
                : block.type === "Learning material"
                  ? block.resource?.name ||
                  (block.content?.length ? lessonParts(block.content) : user ? "Lesson" : "File not added yet")
                  : block.type === "Final exam"
                    ? `Multiple choice + ${block.writtenQuestions || 1} written responses`
                    : "Multiple choice"}
            </span>
            <button
              className="text-button"
              onClick={() => setDetail(block)}
            >
              {block.type === "Announcement"
                ? "Read announcement"
                : "View details"}{" "}
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </article>
      );
    return card;
  }
  const navItems = isInstructor
    ? [
        ["Home", "⌂"],
        ["Create", "+"],
        ["Students", "♧"],
        ["Gradebook", "▤"],
        ["Analytics", "◔"],
      ]
    : [
        ["Home", "⌂"],
        ...(role === "student" ? [["Completed", "✓"]] : []),
        ["My progress", "◷"],
      ];
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="sidebar">
        <Brand />
        <div className="course-picker">
          <span className="eyebrow">COURSE</span>
          <div>Tree Steward Certification</div>
        </div>
        <nav aria-label="Main navigation">
          {navItems.map(([name, icon]) => (
            <button
              key={name}
              className={
                page === name || (name === "Create" && page === "Quizzes")
                  ? "nav-item active"
                  : "nav-item"
              }
              aria-current={
                page === name || (name === "Create" && page === "Quizzes")
                  ? "page"
                  : undefined
              }
              onClick={() => navigate(name)}
            >
              <span aria-hidden="true">{icon}</span>
              {name}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="user-role">
            {user ? user.email : `${isInstructor ? "Instructor" : "Student"} sample view`}
          </span>
          {adminInCourse && (
            <button className="text-button" onClick={backToAdmin}>
              ← Back to admin workspace
            </button>
          )}
          <button className="text-button" onClick={leaveDemo}>
            {user ? "Sign out →" : "Back to sign in →"}
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span>
            Tree Steward Program <span className="slash">/</span> {page}
          </span>
          <div className="topbar-actions">
            {adminInCourse && (
              <>
                <span className="demo-badge">Admin · instructor view</span>
                <button className="secondary" onClick={backToAdmin}>
                  Back to admin
                </button>
              </>
            )}
            <span className="demo-badge">{user ? "Signed in" : "Demo workspace"}</span>
            <ThemeToggle />
            <button className="text-button mobile-signout" onClick={leaveDemo}>
              Sign out
            </button>
          </div>
        </header>
        {preview && (
          <div className="preview-banner">
            <span>
              <strong>Student preview</strong> · Only published content is
              shown.
            </span>
            <button
              className="secondary"
              onClick={() => {
                setPreview(false);
              }}
            >
              Exit preview
            </button>
          </div>
        )}
        <main id="main" tabIndex={-1}>
          {editor?.block?.type === "Learning material" ? (
            <LessonEditor
              key={editor.block.id || "new-lesson"}
              block={editor.block}
              user={user}
              onClose={() => setEditor(null)}
              onSave={saveBlock}
              onDelete={deleteLesson}
            />
          ) : (
          <>
          {notOpenScreen ? (
            <CourseNotOpen
              audience={adminInCourse ? "admin" : role === "instructor" ? "instructor" : "student"}
              email={user?.email}
              error={modulesError}
              onRetry={reloadModules}
              onBackToAdmin={backToAdmin}
            />
          ) : (
          <>
          {!notOpen && (
          <div className="module-toolbar">
            <div>
              <label htmlFor="module-select">YOUR COURSE MODULES</label>
              <select
                id="module-select"
                value={moduleId}
                onChange={(event) => {
                  setModuleId(Number(event.target.value));
                  setMessage("");
                }}
              >
                {modules.map((item) => (
                  <option key={item.id} value={item.id}>
                    Week {item.id}: {item.title}
                    {isInstructor && !managesEveryModule && (item.assigned ?? item.id === 2)
                      ? " · Assigned to you"
                      : ""}
                  </option>
                ))}
              </select>
            </div>
            {isInstructor && (
              <button
                className="secondary preview-button"
                onClick={() => {
                  setPreview(true);
                  setMessage("");
                }}
              >
                Preview as student <span aria-hidden="true">↗</span>
              </button>
            )}
          </div>
          )}
          <div className="page-heading">
            <div>
              <h1 ref={heading} tabIndex={-1}>
                {page === "Home"
                  ? `Module ${moduleId}: ${currentModule?.title ?? ""}`
                  : page === "Create"
                    ? "Create content"
                    : page === "Quizzes"
                      ? quizToOpen
                        ? "Quiz builder"
                        : "Create a quiz"
                      : page === "Students"
                        ? "Students"
                        : page === "Gradebook"
                          ? "Course gradebook"
                          : page === "Analytics"
                            ? "Student engagement"
                            : page === "Completed"
                              ? "Completed"
                              : "Your learning progress"}
              </h1>
            </div>
            {page === "Home" && (
              <span className="week-count">
                WEEK {String(Math.max(moduleIndex, 0) + 1).padStart(2, "0")} /{" "}
                {String(modules.length).padStart(2, "0")}
              </span>
            )}
          </div>
          {isInstructor &&
            !canEdit &&
            (page === "Home" || page === "Create") && (
              <div className="notice">
                {readOnly.text}{" "}
                {readOnly.target && (
                  <button
                    className="text-button"
                    onClick={() => {
                      setModuleId(readOnly.target);
                    }}
                  >
                    {readOnly.action}
                  </button>
                )}
              </div>
            )}
          {message && (
            <p
              role="status"
              className="success-message"
              key={message}
              tabIndex={-1}
              ref={(node) => {
                if (node && focusNextMessage.current) {
                  focusNextMessage.current = false;
                  node.focus();
                }
              }}
            >
              {message}
            </p>
          )}
          {page === "Quizzes" && (
            <QuizWorkspace
              key={`${moduleId}-${role}`}
              moduleId={moduleId}
              user={user}
              canEdit={canEditQuiz}
              openQuizId={quizToOpen}
              onCreated={(quiz) => setQuizToOpen(quiz.id)}
              onPreview={(quiz) => navigateRoute({ quizId: quiz.id })}
              onBack={() => navigate("Create")}
              onDone={() => navigate("Home")}
              onDeleted={(quiz) => {
                navigate("Home");
                setMessage(`Deleted the quiz “${quiz.title}”.`);
              }}
            />
          )}
          {page === "Home" && (
            <>
              {quizError && (
                <p role="alert" className="notice">
                  {quizError}
                </p>
              )}
              {materials.error && (
                <p role="alert" className="notice">
                  {materials.error}
                </p>
              )}
              {announcements.error && (
                <p role="alert" className="notice">
                  {announcements.error}
                </p>
              )}
              <section className="content-stack" aria-label="Module content">
                {itemsToDo.map((item, index) => renderModuleItem(item, index, itemsToDo, "todo"))}
              </section>
              {itemsToDo.length === 0 && (
                <section className="empty-state">
                  <span aria-hidden="true">{itemsDone.length ? "✓" : "✳"}</span>
                  <h2>
                    {itemsDone.length
                      ? "You've completed everything in this module."
                      : isInstructor
                        ? "A fresh page for this week."
                        : "More learning is on its way."}
                  </h2>
                  <p>
                    {itemsDone.length
                      ? "Review finished lessons and quizzes under Completed, or move on to the next module."
                      : isInstructor
                        ? "There's no content in this module yet. Add a lesson, quiz, or announcement to get started."
                        : "Nothing has been published in this module yet. Check back soon, or choose another week."}
                  </p>
                  {itemsDone.length > 0 && (
                    <button className="secondary" onClick={() => navigate("Completed")}>
                      View completed items
                    </button>
                  )}
                </section>
              )}
              {(canEdit || canEditQuiz) && (
                <button
                  className="add-block"
                  onClick={() => navigate("Create")}
                >
                  <span aria-hidden="true">+</span> Add content block
                </button>
              )}
              <div className="module-pagination">
                <button
                  className="text-button"
                  disabled={!previousModule}
                  onClick={() => setModuleId(previousModule.id)}
                >
                  ← Previous module
                </button>
                <button
                  className="text-button"
                  disabled={!nextModule}
                  onClick={() => setModuleId(nextModule.id)}
                >
                  Next module →
                </button>
              </div>
            </>
          )}
          {page === "Create" && (
            <section className="create-grid" aria-label="Choose what to create">
              {[
                ["Announcement", "Share an update"],
                ["Learning material", "Text, PDFs and videos"],
                ["Quiz", "Multiple-choice questions"],
              ].map(([type, summary]) => {
                const ready =
                  type === "Quiz" ? canEditQuiz : canEdit;
                return (
                  <button
                    className="create-card simple"
                    key={type}
                    disabled={!ready}
                    onClick={() => {
                      if (type === "Quiz") {
                        navigateRoute({
                          page: "Quizzes",
                          builderId: null,
                          quizId: null,
                        });
                      } else
                        setEditor({
                          block: {
                            type,
                            title: "",
                            description: "",
                            published: false,
                          },
                        });
                    }}
                  >
                    <h2>{type}</h2>
                    <p>{summary}</p>
                    <span className={ready ? "text-button" : "helper"}>
                      {ready
                        ? "Create →"
                        : type === "Quiz"
                          ? "Not available in this module"
                          : "Coming soon"}
                    </span>
                  </button>
                );
              })}
            </section>
          )}
          {page === "Gradebook" && (
            <Gradebook user={user} role="teacher" />
          )}
          {page === "Analytics" && <StudentAnalytics user={user} moduleId={moduleId} />}
          {page === "Students" && (
            <StudentRoster
              user={user}
              moduleId={moduleId}
              moduleTitle={currentModule?.title}
            />
          )}
          {page === "Completed" && (
            <>
              {completions.error && (
                <p role="alert" className="notice">
                  {completions.error}
                </p>
              )}
              <p className="helper">
                Lessons and announcements you mark complete, and quizzes you've
                taken, in {`Module ${moduleId}`}. Mark an item as not complete
                to put it back on Home.
              </p>
              <section className="content-stack" aria-label="Completed items">
                {itemsDone.map((item, index) => renderModuleItem(item, index, itemsDone, "done"))}
              </section>
              {itemsDone.length === 0 && (
                <section className="empty-state">
                  <span aria-hidden="true">✓</span>
                  <h2>Nothing completed in this module yet.</h2>
                  <p>
                    Use “Mark complete” on a lesson or announcement when you've
                    finished it. Quizzes appear here once you've taken them.
                  </p>
                  <button className="secondary" onClick={() => navigate("Home")}>
                    Back to the module
                  </button>
                </section>
              )}
            </>
          )}
          {page === "My progress" && (
            <>
              <p className="helper">
                To help improve the course, Steward Tree records how long you
                spend on module pages and quizzes while the tab is open. Course
                staff see totals for the class, not your individual activity.
              </p>
              <Gradebook user={user} role="student" />
            </>
          )}
          {!user && (
            <footer className="workspace-footer">
              <span>
                Sample announcements reset on refresh; demo files stay in this
                browser
              </span>
            </footer>
          )}
          </>
          )}
          </>
          )}
        </main>
      </div>
      {editor && editor.block?.type !== "Learning material" && (
        <BlockEditor
          key={editor.block?.id || "new"}
          block={editor.block}
          onClose={() => setEditor(null)}
          onSave={saveBlock}
          onDelete={deleteAnnouncement}
        />
      )}
      {detail && (
        <Modal title={detail.title} onClose={() => setDetail(null)}>
          <span
            className={`type-tag ${detail.type.toLowerCase().replaceAll(" ", "-")}`}
          >
            {detail.type}
          </span>
          {detail.type === "Learning material" ? (
            <div className="learning-resource">
              <LessonContent
                content={detail.content?.length ? detail.content : [
                  ...(detail.description ? [{ id: "legacy-description", type: "text", html: plainTextHtml(detail.description) }] : []),
                  ...(detail.resource ? [{ id: "legacy-resource", type: detail.resource.kind === "video" ? "video" : "pdf", resource: detail.resource, transcript: detail.transcript }] : []),
                ]}
                fallbackResource={detail.resource}
                fallbackTranscript={detail.transcript}
              />
            </div>
          ) : <p className="detail-copy">{detail.description}</p>}
          {tracksCompletion && !preview && detail.type !== "Quiz" && (
            <button
              className="primary"
              disabled={pendingItem === `block-${detail.id}`}
              onClick={async () => {
                const done = completions.ids.includes(detail.id);
                const block = detail;
                setDetail(null);
                await setItemCompleted(block, !done);
              }}
            >
              {completions.ids.includes(detail.id) ? "Mark as not complete" : "✓ Mark complete"}
            </button>
          )}
        </Modal>
      )}
    </div>
  );
}
