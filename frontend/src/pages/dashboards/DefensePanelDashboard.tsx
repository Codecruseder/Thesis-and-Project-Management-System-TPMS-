import { RoleDashboardShell } from '../../components/RoleDashboardShell'

export function DefensePanelDashboard() {
  return (
    <RoleDashboardShell
      expectedRole="DEFENSE_PANEL"
      accentClass="bg-sky-50 text-sky-700"
      description="View upcoming thesis defense assignments, inspect submitted project deliverables, and record rubric evaluations."
    />
  )
}
