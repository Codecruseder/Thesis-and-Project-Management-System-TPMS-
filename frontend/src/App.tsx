import { useEffect } from 'react'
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
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { HomePage } from './pages/HomePage'
import { LoginPage } from './pages/LoginPage'
import { ProfileEditPage } from './pages/ProfileEditPage'
import { ProfilePage } from './pages/ProfilePage'
import { RegisterPage } from './pages/RegisterPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { AdminDashboard } from './pages/dashboards/AdminDashboard'
import { AdminManagementPage } from './pages/admin/AdminManagementPage'
import { StudentManagementPage } from './pages/admin/StudentManagementPage'
import { CoordinatorDashboard } from './pages/dashboards/CoordinatorDashboard'
import { DefensePanelDashboard } from './pages/dashboards/DefensePanelDashboard'
import { FacultyDashboard } from './pages/dashboards/FacultyDashboard'
import { StudentDashboard } from './pages/dashboards/StudentDashboard'
import { FacultyDetailPage } from './pages/faculty/FacultyDetailPage'
import { FacultyDirectoryPage } from './pages/faculty/FacultyDirectoryPage'
import { FacultyManagementPage } from './pages/faculty/FacultyManagementPage'
import { StudentDetailPage } from './pages/students/StudentDetailPage'
import { StudentDirectoryPage } from './pages/students/StudentDirectoryPage'
import { FacultyOpportunitiesPage } from './pages/research/FacultyOpportunitiesPage'
import { OpportunitiesPage } from './pages/research/OpportunitiesPage'
import { OpportunityDetailPage } from './pages/research/OpportunityDetailPage'
import { DefenseEvaluationPage } from './pages/projects/DefenseEvaluationPage'
import { DefenseManagementPage } from './pages/projects/DefenseManagementPage'
import { DefenseSchedulePage } from './pages/projects/DefenseSchedulePage'
import { FacultyRunningProjectsPage } from './pages/projects/FacultyRunningProjectsPage'
import { ProjectReviewPage } from './pages/projects/ProjectReviewPage'
import { SubmissionsPage } from './pages/projects/SubmissionsPage'
import { MyTeamPage } from './pages/teams/MyTeamPage'
import { TeamDetailPage } from './pages/teams/TeamDetailPage'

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
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname])

  return null
}

function App() {
  useGlobal3DHover()

  return (
    <BrowserRouter>
      <ScrollToTop />
      <AuthProvider>
        <ErrorBoundary>
          <Routes>
            <Route element={<StandardShell />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/register" element={<RegisterPage />} />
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
        </ErrorBoundary>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
