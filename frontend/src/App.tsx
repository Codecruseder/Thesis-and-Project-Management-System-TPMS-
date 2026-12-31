import { lazy, Suspense, useEffect } from 'react'
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Footer } from './components/Footer'
import { Navbar } from './components/Navbar'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AuthProvider } from './context/AuthContext'
import { useGlobal3DHover } from './utils/hover3d'
// Eagerly load primary public entry pages for instant first paint
import { HomePage } from './pages/HomePage'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'

// Lazy-load secondary and role-specific pages to dramatically shrink the initial bundle
const ForgotPasswordPage = lazy(() =>
  import('./pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
)
const ResetPasswordPage = lazy(() =>
  import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
)
const VerifyEmailPage = lazy(() =>
  import('./pages/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage })),
)
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
)
const ProfileEditPage = lazy(() =>
  import('./pages/ProfileEditPage').then((m) => ({ default: m.ProfileEditPage })),
)
const AdminDashboard = lazy(() =>
  import('./pages/dashboards/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
)
const AdminManagementPage = lazy(() =>
  import('./pages/admin/AdminManagementPage').then((m) => ({ default: m.AdminManagementPage })),
)
const StudentManagementPage = lazy(() =>
  import('./pages/admin/StudentManagementPage').then((m) => ({ default: m.StudentManagementPage })),
)
const CoordinatorDashboard = lazy(() =>
  import('./pages/dashboards/CoordinatorDashboard').then((m) => ({ default: m.CoordinatorDashboard })),
)
const DefensePanelDashboard = lazy(() =>
  import('./pages/dashboards/DefensePanelDashboard').then((m) => ({ default: m.DefensePanelDashboard })),
)
const FacultyDashboard = lazy(() =>
  import('./pages/dashboards/FacultyDashboard').then((m) => ({ default: m.FacultyDashboard })),
)
const StudentDashboard = lazy(() =>
  import('./pages/dashboards/StudentDashboard').then((m) => ({ default: m.StudentDashboard })),
)
const FacultyDetailPage = lazy(() =>
  import('./pages/faculty/FacultyDetailPage').then((m) => ({ default: m.FacultyDetailPage })),
)
const FacultyDirectoryPage = lazy(() =>
  import('./pages/faculty/FacultyDirectoryPage').then((m) => ({ default: m.FacultyDirectoryPage })),
)
const FacultyManagementPage = lazy(() =>
  import('./pages/faculty/FacultyManagementPage').then((m) => ({ default: m.FacultyManagementPage })),
)
const StudentDetailPage = lazy(() =>
  import('./pages/students/StudentDetailPage').then((m) => ({ default: m.StudentDetailPage })),
)
const StudentDirectoryPage = lazy(() =>
  import('./pages/students/StudentDirectoryPage').then((m) => ({ default: m.StudentDirectoryPage })),
)
const FacultyOpportunitiesPage = lazy(() =>
  import('./pages/research/FacultyOpportunitiesPage').then((m) => ({ default: m.FacultyOpportunitiesPage })),
)
const OpportunitiesPage = lazy(() =>
  import('./pages/research/OpportunitiesPage').then((m) => ({ default: m.OpportunitiesPage })),
)
const OpportunityDetailPage = lazy(() =>
  import('./pages/research/OpportunityDetailPage').then((m) => ({ default: m.OpportunityDetailPage })),
)
const DefenseEvaluationPage = lazy(() =>
  import('./pages/projects/DefenseEvaluationPage').then((m) => ({ default: m.DefenseEvaluationPage })),
)
const DefenseManagementPage = lazy(() =>
  import('./pages/projects/DefenseManagementPage').then((m) => ({ default: m.DefenseManagementPage })),
)
const DefenseSchedulePage = lazy(() =>
  import('./pages/projects/DefenseSchedulePage').then((m) => ({ default: m.DefenseSchedulePage })),
)
const FacultyRunningProjectsPage = lazy(() =>
  import('./pages/projects/FacultyRunningProjectsPage').then((m) => ({ default: m.FacultyRunningProjectsPage })),
)
const ProjectReviewPage = lazy(() =>
  import('./pages/projects/ProjectReviewPage').then((m) => ({ default: m.ProjectReviewPage })),
)
const SubmissionsPage = lazy(() =>
  import('./pages/projects/SubmissionsPage').then((m) => ({ default: m.SubmissionsPage })),
)
const MyTeamPage = lazy(() =>
  import('./pages/teams/MyTeamPage').then((m) => ({ default: m.MyTeamPage })),
)
const TeamDetailPage = lazy(() =>
  import('./pages/teams/TeamDetailPage').then((m) => ({ default: m.TeamDetailPage })),
)

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="flex items-center gap-2.5 text-sm font-medium text-slate-500">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-university-600 border-t-transparent" />
        <span>Loading...</span>
      </div>
    </div>
  )
}

function StandardShell() {
  return (
    <div className="flex min-h-screen flex-col bg-cool-grey text-charcoal">
      <Navbar />
      <div className="flex-1">
        <Outlet />
      </div>
      <Footer />
    </div>
  )
}

function ScrollToTop() {
  const { pathname, hash } = useLocation()

  useEffect(() => {
    if (hash) {
      const targetId = decodeURIComponent(hash.slice(1))
      let attempts = 0
      let timer: number | undefined

      const scrollToTarget = () => {
        const el = document.getElementById(targetId)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' })
          return
        }
        attempts += 1
        if (attempts < 15) {
          timer = window.setTimeout(scrollToTarget, 50)
        }
      }

      const raf = window.requestAnimationFrame(scrollToTarget)
      return () => {
        window.cancelAnimationFrame(raf)
        if (timer !== undefined) window.clearTimeout(timer)
      }
    }

    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname, hash])

  return null
}

function App() {
  useGlobal3DHover()

  return (
    <BrowserRouter>
      <ScrollToTop />
      <AuthProvider>
        <ErrorBoundary>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
            <Route element={<StandardShell />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route
                path="/reset-password/:uid/:token"
                element={<ResetPasswordPage />}
              />
            </Route>

          {/* Profile routes render inside DashboardLayout for sidebar roles */}
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile/edit"
            element={
              <ProtectedRoute>
                <ProfileEditPage />
              </ProtectedRoute>
            }
          />

          {/* Student Dashboard, Faculty Directory & Research Opportunities */}
          <Route
            path="/dashboard/student"
            element={
              <ProtectedRoute allowedRoles={['STUDENT']}>
                <StudentDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'FACULTY']}>
                <FacultyDirectoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/:id"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'FACULTY']}>
                <FacultyDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/students"
            element={
              <ProtectedRoute>
                <StudentDirectoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/students/:id"
            element={
              <ProtectedRoute>
                <StudentDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/opportunities"
            element={
              <ProtectedRoute>
                <OpportunitiesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/opportunities/:id"
            element={
              <ProtectedRoute>
                <OpportunityDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/team"
            element={
              <ProtectedRoute allowedRoles={['STUDENT']}>
                <MyTeamPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teams/:id"
            element={
              <ProtectedRoute allowedRoles={['STUDENT']}>
                <TeamDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/submissions"
            element={
              <ProtectedRoute allowedRoles={['STUDENT']}>
                <SubmissionsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/defense-schedule"
            element={
              <ProtectedRoute allowedRoles={['STUDENT']}>
                <DefenseSchedulePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/projects/:id/submissions"
            element={
              <ProtectedRoute
                allowedRoles={['STUDENT', 'FACULTY', 'COORDINATOR', 'ADMIN']}
              >
                <ProjectReviewPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/defenses/:id/evaluate"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'DEFENSE_PANEL',
                  'FACULTY',
                  'COORDINATOR',
                  'ADMIN',
                ]}
              >
                <DefenseEvaluationPage />
              </ProtectedRoute>
            }
          />

          {/* Defense Panel Dashboard */}
          <Route
            path="/dashboard/defense-panel"
            element={
              <ProtectedRoute allowedRoles={['DEFENSE_PANEL']}>
                <DefensePanelDashboard />
              </ProtectedRoute>
            }
          />

          {/* Faculty Dashboard, Running Projects & Opportunity Management */}
          <Route
            path="/dashboard/faculty"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <FacultyDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/projects"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <FacultyRunningProjectsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/defenses"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <DefenseManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/opportunities"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <FacultyOpportunitiesPage />
              </ProtectedRoute>
            }
          />

          {/* Admin & Coordinator Dashboards + Management Routes */}
          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/defenses"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <DefenseManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/coordinator"
            element={
              <ProtectedRoute allowedRoles={['COORDINATOR']}>
                <CoordinatorDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/coordinator/defenses"
            element={
              <ProtectedRoute allowedRoles={['COORDINATOR']}>
                <DefenseManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty-management"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'COORDINATOR']}>
                <FacultyManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student-management"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <StudentManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin-management"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AdminManagementPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
