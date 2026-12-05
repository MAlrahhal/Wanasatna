import { AdminExperimentalThemesClient } from '@/components/admin/admin-experimental-themes-client';
import { AdminShell } from '@/components/admin/admin-shell-client';

export default function AdminExperimentalThemesPage() {
  return (
    <AdminShell>
      <AdminExperimentalThemesClient />
    </AdminShell>
  );
}
