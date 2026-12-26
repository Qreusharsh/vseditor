import { currentUser } from "@/modules/auth/actions";
import SettingsPanel from "@/modules/dashboard/components/settings-panel";

export default async function SettingsPage() {
  const user = await currentUser();
  return (
    <SettingsPanel
      user={
        user
          ? { name: user.name, email: user.email, role: user.role }
          : null
      }
    />
  );
}
